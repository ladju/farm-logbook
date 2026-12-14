import React, { useEffect, useMemo, useState } from 'react';
import {
  Basket,
  CheckCircle,
  CloudRain,
  Flask,
  Lightning,
  Package,
  Sun,
  WarningCircle,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { CropBatch, FarmPlot, InventoryItem } from '../types/farm';
import {
  computeBatchMetrics,
  formatShortDate,
  todayIsoDate,
} from '../utils/cropCalculator';

interface TodayQueueViewProps {
  batches: CropBatch[];
  plotsById: Map<string, FarmPlot>;
  lowStockItems: InventoryItem[];
  onQuickFertilizeBatch: (batch: CropBatch) => void;
  onBulkFeedDue: (batchIds: string[]) => void;
  onQuickHarvestBatch: (batch: CropBatch) => void;
  onOpenStockManager: () => void;
}

interface RainDaySummary {
  date: string;
  probPct: number;
  rainMm: number;
}

const RAIN_SIM_KEY = 'pelagic_rain_sim';
const RAIN_CACHE_KEY = 'pelagic_rain_cache_v1';
const RAIN_CACHE_TTL_MS = 30 * 60 * 1000;

let inFlightForecastPromise: Promise<RainDaySummary[] | null> | null = null;

function readCachedForecast(): { fresh: boolean; data: RainDaySummary[] | null } {
  try {
    const raw = sessionStorage.getItem(RAIN_CACHE_KEY);
    if (!raw) return { fresh: false, data: null };
    const parsed = JSON.parse(raw) as { ts?: number; data?: RainDaySummary[] | null };
    if (typeof parsed.ts === 'number' && Date.now() - parsed.ts < RAIN_CACHE_TTL_MS) {
      return { fresh: true, data: parsed.data ?? null };
    }
  } catch {
    // ignore storage errors
  }
  return { fresh: false, data: null };
}

function writeCachedForecast(data: RainDaySummary[] | null): void {
  try {
    sessionStorage.setItem(RAIN_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // ignore storage errors
  }
}

function fetchForecastOnce(): Promise<RainDaySummary[] | null> {
  const cached = readCachedForecast();
  if (cached.fresh) return Promise.resolve(cached.data);
  if (inFlightForecastPromise) return inFlightForecastPromise;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);

  inFlightForecastPromise = fetch(
    'https://api.open-meteo.com/v1/forecast?latitude=-6.9175&longitude=107.6191&daily=precipitation_probability_max,precipitation_sum&timezone=auto&forecast_days=3',
    { signal: controller.signal }
  )
    .then((res) => (res.ok ? res.json() : null))
    .then(
      (
        data: {
          daily?: {
            time?: string[];
            precipitation_probability_max?: number[];
            precipitation_sum?: number[];
          };
        } | null
      ) => {
        const times = data?.daily?.time;
        const probs = data?.daily?.precipitation_probability_max;
        const sums = data?.daily?.precipitation_sum;
        if (Array.isArray(times) && Array.isArray(probs) && Array.isArray(sums)) {
          const parsed: RainDaySummary[] = times.slice(0, 3).map((d, idx) => ({
            date: d,
            probPct: Math.round(Number(probs[idx] ?? 0)),
            rainMm: Number((sums[idx] ?? 0).toFixed(1)),
          }));
          writeCachedForecast(parsed);
          return parsed;
        }
        writeCachedForecast(null);
        return null;
      }
    )
    .catch(() => {
      writeCachedForecast(null);
      return null;
    })
    .finally(() => {
      window.clearTimeout(timer);
      inFlightForecastPromise = null;
    });

  return inFlightForecastPromise;
}

export const TodayQueueView: React.FC<TodayQueueViewProps> = ({
  batches,
  plotsById,
  lowStockItems,
  onQuickFertilizeBatch,
  onBulkFeedDue,
  onQuickHarvestBatch,
  onOpenStockManager,
}) => {
  const { t, language, roleMode, simulatedOffline } = useFarmSync();
  const isId = language === 'id';
  const today = todayIsoDate();

  const [rainSim, setRainSim] = useState<boolean>(() => {
    try {
      return localStorage.getItem(RAIN_SIM_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [liveForecast, setLiveForecast] = useState<RainDaySummary[] | null>(
    () => readCachedForecast().data
  );

  useEffect(() => {
    if (simulatedOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return;
    }
    let cancelled = false;
    void fetchForecastOnce().then((parsed) => {
      if (!cancelled && parsed) {
        setLiveForecast(parsed);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [simulatedOffline]);

  const toggleRainSim = () => {
    const next = !rainSim;
    setRainSim(next);
    try {
      localStorage.setItem(RAIN_SIM_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  const { dueFeeds, readyHarvests } = useMemo(() => {
    const active = batches.filter((b) => b.stage !== 'harvested');
    const due = active
      .map((batch) => ({ batch, metrics: computeBatchMetrics(batch, today) }))
      .filter(({ metrics }) => metrics.isFertilizerDue)
      .sort(
        (a, b) => a.metrics.daysUntilFertilizer - b.metrics.daysUntilFertilizer
      );

    const ready = active
      .map((batch) => ({ batch, metrics: computeBatchMetrics(batch, today) }))
      .filter(
        ({ batch, metrics }) =>
          batch.stage === 'ready_to_harvest' || metrics.daysRemaining <= 0
      )
      .sort((a, b) => a.metrics.daysRemaining - b.metrics.daysRemaining);

    return { dueFeeds: due, readyHarvests: ready };
  }, [batches, today]);

  const maxLiveProb = liveForecast
    ? Math.max(0, ...liveForecast.map((d) => d.probPct))
    : 0;
  const maxLiveMm = liveForecast
    ? Math.max(0, ...liveForecast.map((d) => d.rainMm))
    : 0;
  const rainExpected = rainSim || maxLiveProb >= 55 || maxLiveMm >= 5;

  const totalCount = dueFeeds.length + readyHarvests.length + lowStockItems.length;

  return (
    <section
      id="today-action-queue"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      aria-label={t('todayTitle')}
    >
      <div
        className="parchment-card"
        style={{
          padding: 18,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: '1.15rem',
            }}
          >
            {t('todayTitle')}
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
            {totalCount === 0
              ? t('todayEmpty')
              : isId
                ? `${dueFeeds.length} perlu pupuk · ${readyHarvests.length} siap panen · ${lowStockItems.length} stok menipis`
                : `${dueFeeds.length} feed due · ${readyHarvests.length} ready to harvest · ${lowStockItems.length} low stock`}
          </div>
        </div>

        {dueFeeds.length > 0 && (
          <button
            id="btn-bulk-feed-due"
            type="button"
            className="btn-tactile amber"
            onClick={() => onBulkFeedDue(dueFeeds.map((d) => d.batch.id))}
          >
            <Lightning size={17} weight="bold" aria-hidden="true" />
            <span>
              {t('bulkFeedDueBtn')} ({dueFeeds.length})
            </span>
          </button>
        )}
      </div>

      {/* Rain-Aware Spray & Foliar Feed Advisory */}
      <article
        id="rain-advisory-card"
        className="parchment-card"
        style={{
          padding: '14px 16px',
          borderColor: rainExpected ? 'var(--accent-amber)' : 'var(--border-parchment-strong)',
          background: rainExpected ? 'var(--badge-amber-bg)' : 'var(--bg-parchment)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {rainExpected ? (
              <CloudRain size={20} weight="bold" color="var(--badge-amber-ink)" aria-hidden="true" />
            ) : (
              <Sun size={20} weight="bold" color="var(--badge-seafoam-ink)" aria-hidden="true" />
            )}
            <strong style={{ fontSize: '0.92rem' }}>{t('rainAdvisoryTitle')}</strong>
            <span className={`status-badge ${rainExpected ? 'amber' : 'seafoam'}`}>
              {rainSim
                ? isId
                  ? 'Simulasi Hujan 85% · 18 mm'
                  : 'Simulated Rain 85% · 18 mm'
                : liveForecast
                  ? `${maxLiveProb}% · ${maxLiveMm} mm`
                  : isId
                    ? 'Siap Offline'
                    : 'Offline Ready'}
            </span>
          </div>

          <button
            id="btn-toggle-rain-sim"
            type="button"
            className="btn-compact"
            onClick={toggleRainSim}
          >
            <CloudRain size={14} weight="bold" aria-hidden="true" />
            <span>{t('rainSimToggle')}</span>
          </button>
        </div>

        <div style={{ fontSize: '0.82rem', marginTop: 6, color: 'var(--ink-dark)' }}>
          {rainExpected ? (
            <>
              <strong>⚠️ {t('rainWarnMsg')}</strong>
              {dueFeeds.length > 0 && (
                <span>
                  {' '}
                  {isId
                    ? `(${dueFeeds.length} petak dijadwalkan pupuk hari ini — utamakan kocor akar atau tunda hingga reda.)`
                    : `(${dueFeeds.length} plot(s) have fertilizer due today — prefer soil drench or delay foliar spray.)`}
                </span>
              )}
            </>
          ) : (
            <span>✓ {t('rainClearMsg')}</span>
          )}
        </div>

        {liveForecast && !rainSim && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {liveForecast.map((day) => (
              <span key={day.date} className="status-badge subtle">
                {formatShortDate(day.date, language)}: {day.probPct}% ({day.rainMm} mm)
              </span>
            ))}
          </div>
        )}
      </article>

      {totalCount === 0 ? (
        <div
          className="parchment-card"
          style={{
            padding: 28,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <CheckCircle size={34} weight="bold" color="var(--accent-seafoam)" />
          <strong>{t('todayEmpty')}</strong>
        </div>
      ) : (
        <div className="today-queue-grid">
          {/* Due Fertilizer Card */}
          <article className="parchment-card" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Flask size={18} weight="bold" aria-hidden="true" />
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '0.98rem' }}>
                  {t('todayDueFeed')}
                </h3>
              </div>
              <span className="status-badge amber">{dueFeeds.length}</span>
            </div>

            {dueFeeds.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                {isId ? 'Tidak ada jadwal pupuk hari ini.' : 'No fertilizer tasks due today.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {dueFeeds.map(({ batch, metrics }) => {
                  const plot = plotsById.get(batch.plotId);
                  return (
                    <div key={batch.id} className="today-row">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="plot-code-tag">{plot?.code ?? 'Plot'}</span>
                          <strong>{batch.cropName}</strong>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', marginTop: 3 }}>
                          {batch.fertilizerType} · {batch.fertilizerDosage} ·{' '}
                          <strong style={{ color: 'var(--badge-coral-ink)' }}>
                            {metrics.daysUntilFertilizer < 0
                              ? isId
                                ? `Telat ${Math.abs(metrics.daysUntilFertilizer)}h`
                                : `${Math.abs(metrics.daysUntilFertilizer)}d overdue`
                              : formatShortDate(metrics.nextFertilizerDate, language)}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-compact"
                        style={{
                          background: 'var(--accent-amber)',
                          color: 'var(--ink-dark)',
                          borderColor: 'var(--ink-dark)',
                        }}
                        onClick={() => onQuickFertilizeBatch(batch)}
                      >
                        <Flask size={14} weight="bold" aria-hidden="true" />
                        <span>{t('qlFertilizer')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {/* Ready to Harvest Card */}
          <article className="parchment-card" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Basket size={18} weight="bold" aria-hidden="true" />
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '0.98rem' }}>
                  {t('todayReadyHarvest')}
                </h3>
              </div>
              <span className="status-badge seafoam">{readyHarvests.length}</span>
            </div>

            {readyHarvests.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                {isId ? 'Belum ada tanaman siap panen hari ini.' : 'No crops ready to harvest today.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {readyHarvests.map(({ batch, metrics }) => {
                  const plot = plotsById.get(batch.plotId);
                  return (
                    <div key={batch.id} className="today-row">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="plot-code-tag">{plot?.code ?? 'Plot'}</span>
                          <strong>{batch.cropName}</strong>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', marginTop: 3 }}>
                          {batch.variety} · {metrics.growthProgressPercent}% · Target{' '}
                          {batch.targetYieldKg} kg
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-compact"
                        style={{
                          background: 'var(--accent-seafoam)',
                          color: 'var(--ink-dark)',
                          borderColor: 'var(--ink-dark)',
                        }}
                        onClick={() => onQuickHarvestBatch(batch)}
                      >
                        <Basket size={14} weight="bold" aria-hidden="true" />
                        <span>{t('qlHarvest')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {/* Low Stock Warehouse Alerts */}
          <article className="parchment-card" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <WarningCircle size={18} weight="bold" aria-hidden="true" />
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '0.98rem' }}>
                  {t('todayLowStock')}
                </h3>
              </div>
              <span className="status-badge coral">{lowStockItems.length}</span>
            </div>

            {lowStockItems.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                {isId ? 'Semua stok gudang dalam batas aman.' : 'All warehouse supplies above reorder threshold.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {lowStockItems.map((item) => (
                  <div
                    key={item.id}
                    className="today-row"
                    style={{ borderColor: 'var(--accent-coral)' }}
                  >
                    <div>
                      <strong>{item.name}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--badge-coral-ink)', marginTop: 2 }}>
                        {isId ? 'Sisa' : 'Remaining'}:{' '}
                        <strong>
                          {item.qty} {item.unit}
                        </strong>{' '}
                        (min {item.lowAt} {item.unit})
                      </div>
                    </div>
                    {roleMode === 'owner' && (
                      <button
                        type="button"
                        className="btn-compact"
                        onClick={onOpenStockManager}
                      >
                        <Package size={14} weight="bold" aria-hidden="true" />
                        <span>{isId ? 'Restok' : 'Restock'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
};
