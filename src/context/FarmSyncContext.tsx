import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CROP_PRESETS,
  createEmptyFreshSnapshot,
  createInitialSeedSnapshot,
} from '../data/seedData';
import {
  clearOutboxIdb,
  enqueueOutboxIdb,
  loadOutboxFromIdb,
  loadSnapshotFromIdb,
  removeFromOutboxIdb,
  saveSnapshotToIdb,
} from '../db/indexedDb';
import {
  formatMoneyByCurrency,
  TRANSLATIONS,
  type AppCurrency,
  type AppLanguage,
  type AppThemeMode,
  type TranslationKey,
} from '../i18n/translations';
import type {
  AppRoleMode,
  FarmDatabaseSnapshot,
  SyncMutationEnvelope,
  SyncMutationPayload,
} from '../types/farm';
import { applyMutationToSnapshot } from '../utils/applyMutation';
import { todayIsoDate } from '../utils/cropCalculator';
import {
  FarmSyncContext,
  type BackendMode,
  type FarmSyncContextValue,
  type SyncConnectionState,
  type ToastBanner,
} from './farmSyncShared';

function isStaticHostedEnv(): boolean {
  if (import.meta.env.VITE_STATIC_PWA === 'true') return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app')
  );
}

function hashOwnerPin(pin: string): string {
  const clean = pin.trim();
  if (!clean) return '';
  let h = 2166136261;
  const salted = `pelagic-pin-v1:${clean}`;
  for (let i = 0; i < salted.length; i += 1) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `pin_${(h >>> 0).toString(16)}`;
}

function safeLocalGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore in sandboxed iframe
  }
}

function getOrCreateClientId(): string {
  const key = 'pelagic_grove_client_id';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const created = `client-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return `client-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getInitialUrlParams(): { farm: string | null; plot: string | null } {
  if (typeof window === 'undefined') return { farm: null, plot: null };
  const params = new URLSearchParams(window.location.search);
  return {
    farm: params.get('farm'),
    plot: params.get('plot'),
  };
}

export const FarmSyncProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [canonicalSnapshot, setCanonicalSnapshot] =
    useState<FarmDatabaseSnapshot>(() => createInitialSeedSnapshot());
  const [outbox, setOutbox] = useState<SyncMutationEnvelope[]>([]);
  const [themeMode, setThemeModeState] = useState<AppThemeMode>(
    () => (safeLocalGet('pelagic_theme') as AppThemeMode) || 'dark'
  );
  const [language, setLanguageState] = useState<AppLanguage>(
    () => (safeLocalGet('pelagic_lang') as AppLanguage) || 'id'
  );
  const [currency, setCurrencyState] = useState<AppCurrency>(
    () => (safeLocalGet('pelagic_curr') as AppCurrency) || 'IDR'
  );
  const [roleMode, setRoleModeState] = useState<AppRoleMode>(
    () => (safeLocalGet('pelagic_role') === 'worker' ? 'worker' : 'owner')
  );
  const [ownerPinHash, setOwnerPinHashState] = useState<string>(
    () => safeLocalGet('pelagic_owner_pin') || ''
  );
  const [activeFarmId, setActiveFarmIdState] = useState<string>(
    () => getInitialUrlParams().farm || 'farm-north'
  );
  const [activeOperatorId, setActiveOperatorIdState] = useState<string>(
    () => safeLocalGet('pelagic_active_operator') || 'op-maya'
  );
  const [selectedPlotId, setSelectedPlotIdState] = useState<string | null>(
    () => getInitialUrlParams().plot
  );
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOfflineState] = useState<boolean>(
    () => safeLocalGet('pelagic_sim_offline') === '1'
  );
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [backendMode, setBackendMode] = useState<BackendMode>(() =>
    isStaticHostedEnv() ? 'local_only' : 'checking'
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [connectedPeers, setConnectedPeers] = useState<number>(1);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastBanner[]>([]);

  const clientIdRef = useRef<string>(getOrCreateClientId());
  const wsRef = useRef<WebSocket | null>(null);
  const outboxRef = useRef<SyncMutationEnvelope[]>([]);

  useEffect(() => {
    outboxRef.current = outbox;
  }, [outbox]);

  const effectiveOnline = browserOnline && !simulatedOffline;

  const pushToast = useCallback(
    (
      text: string,
      tone: ToastBanner['tone'] = 'seafoam',
      undoAction?: () => void,
      undoLabel?: string
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, tone, text, undoAction, undoLabel },
      ]);
      window.setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        undoAction ? 5600 : 4200
      );
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const snapshot = useMemo(() => {
    let computed = canonicalSnapshot;
    for (const env of outbox) {
      computed = applyMutationToSnapshot(computed, env);
    }
    return computed;
  }, [canonicalSnapshot, outbox]);

  const pendingLogIds = useMemo(() => {
    const ids = new Set<string>();
    for (const env of outbox) {
      const p = env.payload;
      if (p.type === 'LOG_HARVEST' || p.type === 'UPDATE_HARVEST') {
        ids.add(p.log.id);
      } else if (
        p.type === 'MARK_HARVEST_PAID' ||
        p.type === 'RECORD_HARVEST_PAYMENT'
      ) {
        ids.add(p.logId);
      } else if (p.type === 'LOG_EXPENSE' || p.type === 'UPDATE_EXPENSE') {
        ids.add(p.expense.id);
      } else if (p.type === 'LOG_FERTILIZER') {
        ids.add(p.log.id);
        if (p.autoLogCostExpense) ids.add(p.autoLogCostExpense.id);
      }
    }
    return ids;
  }, [outbox]);

  const cropPresets = useMemo(
    () =>
      snapshot.cropPresets && snapshot.cropPresets.length > 0
        ? snapshot.cropPresets
        : CROP_PRESETS,
    [snapshot.cropPresets]
  );

  const activeOperator = useMemo(() => {
    return (
      snapshot.operators.find((o) => o.id === activeOperatorId) ??
      snapshot.operators[0]
    );
  }, [snapshot.operators, activeOperatorId]);

  const snapshotRef = useRef(snapshot);
  const activeFarmIdRef = useRef(activeFarmId);
  const activeOperatorRef = useRef(activeOperator);
  const effectiveOnlineRef = useRef(effectiveOnline);
  const backendModeRef = useRef<BackendMode>(backendMode);

  useEffect(() => {
    snapshotRef.current = snapshot;
    activeFarmIdRef.current = activeFarmId;
    activeOperatorRef.current = activeOperator;
    effectiveOnlineRef.current = effectiveOnline;
    backendModeRef.current = backendMode;
  }, [snapshot, activeFarmId, activeOperator, effectiveOnline, backendMode]);

  useEffect(() => {
    if (backendMode !== 'checking' || !effectiveOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}api/health`, {
          cache: 'no-store',
        });
        if (cancelled) return;
        const ctype = res.headers.get('content-type') || '';
        if (res.ok && ctype.includes('application/json')) {
          setBackendMode('server');
        } else {
          setBackendMode('local_only');
        }
      } catch {
        // Offline or unreachable right now — stay in checking until reachable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backendMode, effectiveOnline]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedSnap, savedOutbox] = await Promise.all([
        loadSnapshotFromIdb(),
        loadOutboxFromIdb(),
      ]);
      if (cancelled) return;
      if (savedSnap && savedSnap.farms.length > 0) {
        setCanonicalSnapshot(savedSnap);
      }
      if (savedOutbox.length > 0) {
        setOutbox(savedOutbox);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('pelagic_grove_tab_sync');
    channel.onmessage = (ev) => {
      const data = ev.data as {
        type?: string;
        snapshot?: FarmDatabaseSnapshot;
      };
      if (data?.type === 'LOCAL_SNAPSHOT' && data.snapshot) {
        setCanonicalSnapshot((prev) =>
          data.snapshot && data.snapshot.revision >= prev.revision
            ? data.snapshot
            : prev
        );
      }
    };
    return () => channel.close();
  }, []);

  const flushOutboxNow = useCallback(async () => {
    if (!effectiveOnline) return;
    const pending = outboxRef.current;

    if (backendModeRef.current === 'local_only') {
      if (pending.length === 0) return;
      const syncedIds = pending.map((m) => m.id);
      setCanonicalSnapshot((prev) => {
        let nextSnap = prev;
        for (const env of pending) {
          nextSnap = applyMutationToSnapshot(nextSnap, env);
        }
        void saveSnapshotToIdb(nextSnap);
        return nextSnap;
      });
      await removeFromOutboxIdb(syncedIds);
      setOutbox((prev) => prev.filter((m) => !syncedIds.includes(m.id)));
      setLastSyncedAt(new Date().toISOString());
      pushToast(
        `Saved ${pending.length} queued offline field log${pending.length > 1 ? 's' : ''} to device storage`,
        'seafoam'
      );
      return;
    }

    if (backendModeRef.current !== 'server') return;

    if (pending.length === 0) {
      try {
        const res = await fetch('/api/snapshot');
        if (res.ok) {
          const body = (await res.json()) as {
            snapshot: FarmDatabaseSnapshot;
            connectedPeers?: number;
          };
          setCanonicalSnapshot(body.snapshot);
          await saveSnapshotToIdb(body.snapshot);
          if (body.connectedPeers) setConnectedPeers(body.connectedPeers);
          setLastSyncedAt(new Date().toISOString());
        }
      } catch {
        // Stay gracefully in local IndexedDB mode
      }
      return;
    }

    setIsSyncing(true);
    try {
      const res = await fetch('/api/mutations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mutations: pending }),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          appliedIds: string[];
          snapshot: FarmDatabaseSnapshot;
          connectedPeers?: number;
        };
        const syncedIds = pending.map((m) => m.id);
        await removeFromOutboxIdb(syncedIds);
        setOutbox((prev) => prev.filter((m) => !syncedIds.includes(m.id)));
        setCanonicalSnapshot(body.snapshot);
        await saveSnapshotToIdb(body.snapshot);
        if (body.connectedPeers) setConnectedPeers(body.connectedPeers);
        setLastSyncedAt(new Date().toISOString());
        if (pending.length > 0) {
          pushToast(
            `Synced ${pending.length} queued offline field log${pending.length > 1 ? 's' : ''} to server`,
            'seafoam'
          );
        }
      }
    } catch {
      // Keep safely in IndexedDB outbox
    } finally {
      setIsSyncing(false);
    }
  }, [effectiveOnline, pushToast]);

  useEffect(() => {
    if (!effectiveOnline || backendMode !== 'server') {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (effectiveOnline && backendMode === 'local_only') {
        queueMicrotask(() => {
          void flushOutboxNow();
        });
      }
      return;
    }

    let closedIntentionally = false;
    let retryTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws-sync`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        setWsConnected(true);
        void flushOutboxNow();
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            snapshot?: FarmDatabaseSnapshot;
            connectedPeers?: number;
            appliedIds?: string[];
            ackedIds?: string[];
          };

          if (typeof msg.connectedPeers === 'number') {
            setConnectedPeers(msg.connectedPeers);
          }

          if (msg.type === 'SNAPSHOT_SYNC' && msg.snapshot) {
            setCanonicalSnapshot(msg.snapshot);
            void saveSnapshotToIdb(msg.snapshot);
            setLastSyncedAt(new Date().toISOString());
          } else if (msg.type === 'MUTATIONS_ACK' && msg.snapshot) {
            const acked = msg.ackedIds ?? msg.appliedIds ?? [];
            if (acked.length > 0) {
              void removeFromOutboxIdb(acked);
              setOutbox((prev) => prev.filter((m) => !acked.includes(m.id)));
            }
            setCanonicalSnapshot(msg.snapshot);
            void saveSnapshotToIdb(msg.snapshot);
            setLastSyncedAt(new Date().toISOString());
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedIntentionally) {
          retryTimer = window.setTimeout(connect, 3000);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();
    queueMicrotask(() => {
      void flushOutboxNow();
    });

    return () => {
      closedIntentionally = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [backendMode, effectiveOnline, flushOutboxNow]);

  const dispatchMutation = useCallback(
    async (payload: SyncMutationPayload, farmIdOverride?: string) => {
      const currentOp = activeOperatorRef.current;
      const currentFarmId = activeFarmIdRef.current;
      const isOnlineNow = effectiveOnlineRef.current;
      const modeNow = backendModeRef.current;

      const envelope: SyncMutationEnvelope = {
        id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        clientId: clientIdRef.current,
        operatorId: currentOp.id,
        operatorName: currentOp.name,
        operatorColor: currentOp.avatarColor,
        farmId: farmIdOverride ?? currentFarmId,
        createdAt: new Date().toISOString(),
        payload,
      };

      if (modeNow === 'local_only' && isOnlineNow) {
        let committedSnapshot: FarmDatabaseSnapshot | null = null;
        setCanonicalSnapshot((prev) => {
          const updated = applyMutationToSnapshot(prev, envelope);
          committedSnapshot = updated;
          void saveSnapshotToIdb(updated);
          return updated;
        });
        setLastSyncedAt(new Date().toISOString());
        if (committedSnapshot && typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('pelagic_grove_tab_sync');
            bc.postMessage({ type: 'LOCAL_SNAPSHOT', snapshot: committedSnapshot });
            bc.close();
          } catch {
            // Ignore
          }
        }
        return;
      }

      setOutbox((prev) => [...prev, envelope]);
      await enqueueOutboxIdb(envelope);

      if (!isOnlineNow && typeof BroadcastChannel !== 'undefined') {
        try {
          const nextLocal = applyMutationToSnapshot(snapshotRef.current, envelope);
          const bc = new BroadcastChannel('pelagic_grove_tab_sync');
          bc.postMessage({ type: 'LOCAL_SNAPSHOT', snapshot: nextLocal });
          bc.close();
        } catch {
          // Ignore
        }
      }

      if (isOnlineNow && modeNow !== 'local_only') {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'PUSH_MUTATIONS',
              mutations: [envelope],
            })
          );
          setLastSyncedAt(new Date().toISOString());
        } else {
          try {
            const res = await fetch('/api/mutations', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mutations: [envelope] }),
            });
            if (res.ok) {
              const body = (await res.json()) as {
                snapshot: FarmDatabaseSnapshot;
              };
              await removeFromOutboxIdb([envelope.id]);
              setOutbox((prev) => prev.filter((m) => m.id !== envelope.id));
              setCanonicalSnapshot(body.snapshot);
              await saveSnapshotToIdb(body.snapshot);
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {
            // Kept safely in IndexedDB outbox
          }
        }
      }
    },
    []
  );

  const setActiveFarmId = useCallback(
    (farmId: string) => {
      setActiveFarmIdState(farmId);
      setSelectedPlotIdState(null);
      void dispatchMutation(
        {
          type: 'UPDATE_PRESENCE',
          operatorId: activeOperator.id,
          activeFarmId: farmId,
          activePlotId: null,
        },
        farmId
      );
    },
    [activeOperator.id, dispatchMutation]
  );

  const setSelectedPlotId = useCallback(
    (plotId: string | null) => {
      setSelectedPlotIdState(plotId);
      void dispatchMutation({
        type: 'UPDATE_PRESENCE',
        operatorId: activeOperator.id,
        activeFarmId,
        activePlotId: plotId,
      });
    },
    [activeFarmId, activeOperator.id, dispatchMutation]
  );

  const setActiveOperatorId = useCallback((operatorId: string) => {
    setActiveOperatorIdState(operatorId);
    safeLocalSet('pelagic_active_operator', operatorId);
  }, []);

  const setSimulatedOffline = useCallback(
    (offline: boolean) => {
      setSimulatedOfflineState(offline);
      safeLocalSet('pelagic_sim_offline', offline ? '1' : '0');
      if (offline) {
        setWsConnected(false);
        pushToast(
          'Field Offline Mode enabled — changes save locally to IndexedDB outbox',
          'amber'
        );
      } else {
        pushToast('Reconnecting to expedition sync server…', 'seafoam');
      }
    },
    [pushToast]
  );

  const simulateCrewFieldUpdate = useCallback(async () => {
    const crewmates = snapshot.operators.filter(
      (op) => op.id !== activeOperator.id
    );
    const peer =
      crewmates[Math.floor(Math.random() * crewmates.length)] ?? activeOperator;
    const farmBatches = snapshot.cropBatches.filter(
      (b) => b.farmId === activeFarmId && b.stage !== 'harvested'
    );
    const targetBatch = farmBatches[0];
    if (!targetBatch) {
      pushToast(
        'No active crop batch in this farm for teammate simulation',
        'amber'
      );
      return;
    }

    const today = todayIsoDate();
    const weight = Number((6.5 + Math.random() * 9.5).toFixed(1));
    const envelope: SyncMutationEnvelope = {
      id: `mut-peer-${Date.now()}`,
      clientId: 'peer-field-tablet',
      operatorId: peer.id,
      operatorName: peer.name,
      operatorColor: peer.avatarColor,
      farmId: activeFarmId,
      createdAt: new Date().toISOString(),
      payload: {
        type: 'LOG_HARVEST',
        log: {
          id: `hlog-peer-${Date.now()}`,
          farmId: activeFarmId,
          plotId: targetBatch.plotId,
          batchId: targetBatch.id,
          cropName: targetBatch.cropName,
          variety: targetBatch.variety,
          harvestDate: today,
          weightKg: weight,
          qualityGrade: 'Grade A',
          saleValueUsd: Number((weight * 6.5).toFixed(2)),
          buyerName: 'Bancho Harbor Kitchen',
          operatorId: peer.id,
          operatorName: peer.name,
          photoDataUrl: null,
          notes: `Live field tablet pick logged by ${peer.name}.`,
          createdAt: new Date().toISOString(),
        },
        markBatchHarvested: false,
      },
    };

    if (effectiveOnline && backendModeRef.current === 'local_only') {
      setCanonicalSnapshot((prev) => {
        const updated = applyMutationToSnapshot(prev, envelope);
        void saveSnapshotToIdb(updated);
        return updated;
      });
      pushToast(
        `${peer.name} logged ${weight} kg ${targetBatch.cropName}`,
        'seafoam'
      );
      return;
    }

    if (effectiveOnline && backendModeRef.current !== 'local_only') {
      try {
        const res = await fetch('/api/mutations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mutations: [envelope] }),
        });
        if (res.ok) {
          const body = (await res.json()) as {
            snapshot: FarmDatabaseSnapshot;
          };
          setCanonicalSnapshot(body.snapshot);
          await saveSnapshotToIdb(body.snapshot);
          pushToast(
            `${peer.name} logged ${weight} kg ${targetBatch.cropName} in real time`,
            'seafoam'
          );
          return;
        }
      } catch {
        // Fallback local
      }
    }

    setOutbox((prev) => [...prev, envelope]);
    await enqueueOutboxIdb(envelope);
    pushToast(
      `Queued simulated crew pick (${weight} kg by ${peer.name}) in offline outbox`,
      'amber'
    );
  }, [
    activeFarmId,
    activeOperator,
    effectiveOnline,
    pushToast,
    snapshot.cropBatches,
    snapshot.operators,
  ]);

  const resetDemoDatabase = useCallback(async () => {
    await clearOutboxIdb();
    setOutbox([]);
    try {
      localStorage.removeItem('pelagic_rain_sim');
    } catch {
      // ignore
    }
    if (effectiveOnline && backendModeRef.current === 'server') {
      try {
        const res = await fetch('/api/reset', { method: 'POST' });
        if (res.ok) {
          const body = (await res.json()) as {
            snapshot: FarmDatabaseSnapshot;
          };
          setCanonicalSnapshot(body.snapshot);
          await saveSnapshotToIdb(body.snapshot);
          setActiveFarmIdState('farm-north');
          setSelectedPlotIdState(null);
          pushToast(
            language === 'id'
              ? '↺ Data contoh (demo) berhasil dimuat ulang'
              : '↺ Demo sample dataset restored',
            'seafoam'
          );
          return;
        }
      } catch {
        // Fallback below
      }
    }
    const fresh = createInitialSeedSnapshot();
    setCanonicalSnapshot(fresh);
    await saveSnapshotToIdb(fresh);
    setActiveFarmIdState('farm-north');
    setSelectedPlotIdState(null);
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('pelagic_grove_tab_sync');
        bc.postMessage({ type: 'LOCAL_SNAPSHOT', snapshot: fresh });
        bc.close();
      } catch {
        // Ignore
      }
    }
    pushToast(
      language === 'id'
        ? '↺ Data contoh (demo) berhasil dimuat ulang'
        : '↺ Demo sample dataset restored',
      'seafoam'
    );
  }, [effectiveOnline, language, pushToast]);

  const clearAllDataToBlank = useCallback(async () => {
    await clearOutboxIdb();
    setOutbox([]);
    try {
      localStorage.removeItem('pelagic_rain_sim');
    } catch {
      // ignore
    }
    const blank = createEmptyFreshSnapshot(language);
    if (effectiveOnline && backendModeRef.current === 'server') {
      await dispatchMutation(
        { type: 'RESTORE_SNAPSHOT', snapshot: blank },
        'farm-main'
      );
    } else {
      setCanonicalSnapshot(blank);
      await saveSnapshotToIdb(blank);
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('pelagic_grove_tab_sync');
          bc.postMessage({ type: 'LOCAL_SNAPSHOT', snapshot: blank });
          bc.close();
        } catch {
          // Ignore
        }
      }
    }
    setActiveFarmIdState('farm-main');
    setActiveOperatorIdState('op-owner');
    safeLocalSet('pelagic_active_operator', 'op-owner');
    setSelectedPlotIdState(null);
    pushToast(
      language === 'id'
        ? '✓ Semua data dihapus — mulai dari kebun kosong!'
        : '✓ All data cleared — starting with a clean empty farm!',
      'seafoam'
    );
  }, [dispatchMutation, effectiveOnline, language, pushToast]);

  const connectionState: SyncConnectionState = useMemo(() => {
    if (!effectiveOnline) {
      return outbox.length > 0 ? 'offline_queued' : 'offline_ready';
    }
    if (backendMode === 'local_only') return 'offline_ready';
    if (isSyncing || outbox.length > 0) return 'syncing';
    return wsConnected ? 'live_synced' : 'offline_ready';
  }, [backendMode, effectiveOnline, isSyncing, outbox.length, wsConnected]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeMode);
    document.body.setAttribute('data-theme', themeMode);
  }, [themeMode]);

  const setThemeMode = useCallback((mode: AppThemeMode) => {
    setThemeModeState(mode);
    safeLocalSet('pelagic_theme', mode);
  }, []);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    safeLocalSet('pelagic_lang', lang);
  }, []);

  const setCurrency = useCallback((curr: AppCurrency) => {
    setCurrencyState(curr);
    safeLocalSet('pelagic_curr', curr);
  }, []);

  const setRoleMode = useCallback((role: AppRoleMode) => {
    setRoleModeState(role);
    safeLocalSet('pelagic_role', role);
  }, []);

  const setOwnerPin = useCallback((pin: string) => {
    const hashed = hashOwnerPin(pin);
    setOwnerPinHashState(hashed);
    safeLocalSet('pelagic_owner_pin', hashed);
  }, []);

  const verifyOwnerPin = useCallback(
    (pin: string): boolean => {
      if (!ownerPinHash) return true;
      return hashOwnerPin(pin) === ownerPinHash;
    },
    [ownerPinHash]
  );

  const t = useCallback(
    (key: TranslationKey): string => {
      return TRANSLATIONS[language][key] ?? TRANSLATIONS.en[key];
    },
    [language]
  );

  const formatMoney = useCallback(
    (amountUsd: number, compact = false): string => {
      return formatMoneyByCurrency(amountUsd, currency, compact);
    },
    [currency]
  );

  const value: FarmSyncContextValue = {
    snapshot,
    cropPresets,
    backendMode,
    themeMode,
    setThemeMode,
    language,
    setLanguage,
    currency,
    setCurrency,
    roleMode,
    setRoleMode,
    hasOwnerPin: Boolean(ownerPinHash),
    setOwnerPin,
    verifyOwnerPin,
    t,
    formatMoney,
    activeFarmId,
    setActiveFarmId,
    activeOperator,
    setActiveOperatorId,
    selectedPlotId,
    setSelectedPlotId,
    outboxCount: outbox.length,
    pendingLogIds,
    connectedPeers,
    simulatedOffline,
    setSimulatedOffline,
    connectionState,
    lastSyncedAt,
    toasts,
    dismissToast,
    pushToast,
    dispatchMutation,
    flushOutboxNow,
    simulateCrewFieldUpdate,
    resetDemoDatabase,
    clearAllDataToBlank,
  };

  return (
    <FarmSyncContext.Provider value={value}>
      {children}
    </FarmSyncContext.Provider>
  );
};
