import { createContext, useContext } from 'react';
import type {
  AppCurrency,
  AppLanguage,
  AppThemeMode,
  TranslationKey,
} from '../i18n/translations';
import type {
  AppRoleMode,
  CropPreset,
  FarmDatabaseSnapshot,
  Operator,
  SyncMutationPayload,
} from '../types/farm';

export type BackendMode = 'checking' | 'server' | 'local_only';

export type SyncConnectionState =
  | 'live_synced'
  | 'syncing'
  | 'offline_queued'
  | 'offline_ready';

export interface ToastBanner {
  id: string;
  tone: 'seafoam' | 'amber' | 'coral';
  text: string;
  undoLabel?: string;
  undoAction?: () => void;
}

export interface FarmSyncContextValue {
  snapshot: FarmDatabaseSnapshot;
  cropPresets: CropPreset[];
  backendMode: BackendMode;
  themeMode: AppThemeMode;
  setThemeMode: (mode: AppThemeMode) => void;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  currency: AppCurrency;
  setCurrency: (curr: AppCurrency) => void;
  roleMode: AppRoleMode;
  setRoleMode: (role: AppRoleMode) => void;
  hasOwnerPin: boolean;
  setOwnerPin: (pin: string) => void;
  verifyOwnerPin: (pin: string) => boolean;
  t: (key: TranslationKey) => string;
  formatMoney: (amountUsd: number, compact?: boolean) => string;
  activeFarmId: string;
  setActiveFarmId: (farmId: string) => void;
  activeOperator: Operator;
  setActiveOperatorId: (operatorId: string) => void;
  selectedPlotId: string | null;
  setSelectedPlotId: (plotId: string | null) => void;
  outboxCount: number;
  pendingLogIds: Set<string>;
  connectedPeers: number;
  simulatedOffline: boolean;
  setSimulatedOffline: (offline: boolean) => void;
  connectionState: SyncConnectionState;
  lastSyncedAt: string | null;
  toasts: ToastBanner[];
  dismissToast: (id: string) => void;
  pushToast: (
    text: string,
    tone?: ToastBanner['tone'],
    undoAction?: () => void,
    undoLabel?: string
  ) => void;
  dispatchMutation: (
    payload: SyncMutationPayload,
    farmIdOverride?: string
  ) => Promise<void>;
  flushOutboxNow: () => Promise<void>;
  simulateCrewFieldUpdate: () => Promise<void>;
  resetDemoDatabase: () => Promise<void>;
  clearAllDataToBlank: () => Promise<void>;
}

export const FarmSyncContext = createContext<FarmSyncContextValue | null>(null);

export function useFarmSync(): FarmSyncContextValue {
  const ctx = useContext(FarmSyncContext);
  if (!ctx) {
    throw new Error('useFarmSync must be used within a FarmSyncProvider');
  }
  return ctx;
}
