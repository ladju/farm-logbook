import React, { useEffect, useState } from 'react';
import {
  Basket,
  Coins,
  Copy,
  Flask,
  PencilSimple,
  Plant,
  Printer,
  X,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type {
  CropBatch,
  Farm,
  FarmPlot,
  FertilizerLog,
  HarvestLog,
  PlotHealthStatus,
} from '../types/farm';
import {
  buildPlotQuickLogUrl,
  computeBatchMetrics,
  formatDisplayDate,
  formatShortDate,
} from '../utils/cropCalculator';
import type { QuickLogKind } from './FieldQuickLogBar';
import { QrCodeSvg } from './QrCodeSvg';

interface PlotInspectorDrawerProps {
  farm: Farm;
  plot: FarmPlot;
  batch: CropBatch | undefined;
  fertilizerLogs: FertilizerLog[];
  harvestLogs: HarvestLog[];
  qrFocusedMode?: boolean;
  onClose: () => void;
  onQuickAction: (kind: QuickLogKind, batchId?: string) => void;
  onPlantBatchInPlot: (plotId: string) => void;
  onEditBatch?: (batch: CropBatch) => void;
}

export const PlotInspectorDrawer: React.FC<PlotInspectorDrawerProps> = ({
  farm,
  plot,
  batch,
  fertilizerLogs,
  harvestLogs,
  qrFocusedMode = false,
  onClose,
  onQuickAction,
  onPlantBatchInPlot,
  onEditBatch,
}) => {
  const { dispatchMutation, pushToast, roleMode, language, t } = useFarmSync();
  const isWorker = roleMode === 'worker';
  const isId = language === 'id';

  const [healthStatus, setHealthStatus] = useState<PlotHealthStatus>(
    plot.healthStatus
  );
  const [showQrBox, setShowQrBox] = useState<boolean>(qrFocusedMode);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const metrics = batch ? computeBatchMetrics(batch) : null;
  const qrUrl = buildPlotQuickLogUrl(farm.id, plot.id);
  const cropHistory = Array.isArray(plot.cropHistory) ? plot.cropHistory : [];

  const handleSaveTelemetry = async (e: React.FormEvent) => {
    e.preventDefault();
    await dispatchMutation(
      {
        type: 'UPDATE_PLOT_STATUS',
        plotId: plot.id,
        moisturePercent: plot.moisturePercent,
        healthStatus,
        pestAlert: false,
        pestNote: '',
      },
      farm.id
    );
    pushToast(
      isId
        ? `Status petak ${plot.code} tersimpan`
        : `Saved bed status for ${plot.code}`,
      'seafoam'
    );
  };

  const copyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      pushToast(
        isId
          ? `Tautan QR ${plot.code} disalin`
          : `Copied QR quick-log URL for ${plot.code}`,
        'seafoam'
      );
    } catch {
      pushToast(qrUrl, 'amber');
    }
  };

  return (
    <div
      className="modal-scrim"
      style={{ justifyContent: 'flex-end', padding: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-plot-title"
      onClick={onClose}
    >
      <div
        className="parchment-card drawer-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="plot-code-tag">{plot.code}</span>
              <span className="status-badge subtle">{farm.name}</span>
            </div>
            <h2
              id="drawer-plot-title"
              style={{
                margin: '6px 0 0',
                fontFamily: 'var(--font-display)',
                fontSize: '1.25rem',
              }}
            >
              {batch ? `${batch.cropName} · ${batch.variety}` : t('gridFallowBed')}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close plot inspector"
            className="btn-compact"
            onClick={onClose}
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Thumb-Ergonomic Quick Actions for Mobile QR Field Scans */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: batch
              ? isWorker
                ? 'repeat(2, 1fr)'
                : 'repeat(3, 1fr)'
              : '1fr',
            gap: 8,
            marginBottom: 18,
          }}
        >
          {batch ? (
            <>
              <button
                type="button"
                className="btn-tactile seafoam"
                onClick={() => onQuickAction('harvest', batch.id)}
              >
                <Basket size={18} weight="bold" aria-hidden="true" />
                <span>{t('qlHarvest')}</span>
              </button>
              <button
                type="button"
                className="btn-tactile amber"
                onClick={() => onQuickAction('fertilizer', batch.id)}
              >
                <Flask size={18} weight="bold" aria-hidden="true" />
                <span>{t('qlFertilizer')}</span>
              </button>
              {!isWorker && (
                <button
                  type="button"
                  className="btn-tactile coral"
                  onClick={() => onQuickAction('expense', batch.id)}
                >
                  <Coins size={18} weight="bold" aria-hidden="true" />
                  <span>{t('qlExpense')}</span>
                </button>
              )}
            </>
          ) : (
            <button
              id="btn-drawer-plant-batch"
              type="button"
              className="btn-tactile seafoam"
              onClick={() => onPlantBatchInPlot(plot.id)}
            >
              <Plant size={18} weight="bold" aria-hidden="true" />
              <span>
                {t('drawerPlantInPlot')} {plot.code}
              </span>
            </button>
          )}
        </div>

        {/* Plot Crop Rotation History */}
        {cropHistory.length > 0 && (
          <div
            id="plot-crop-history"
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'var(--bg-parchment-highlight)',
              border: '1px solid var(--border-parchment-strong)',
              marginBottom: 16,
            }}
          >
            <strong style={{ display: 'block', fontSize: '0.84rem', marginBottom: 6 }}>
              🔄 {t('cropHistoryTitle')}
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {cropHistory.slice(0, 4).map((h, idx) => (
                <span key={`${h.cropName}-${h.endedDate}-${idx}`} className="status-badge subtle">
                  {h.cropName} · {h.family} ({formatShortDate(h.endedDate, language)})
                </span>
              ))}
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--ink-secondary)', marginTop: 6 }}>
              {isId
                ? 'Hindari menanam famili botani yang sama berturut-turut untuk menjaga kesuburan tanah.'
                : 'Rotate botanical families across cycles to reduce soil-borne disease pressure.'}
            </div>
          </div>
        )}

        {/* Toggleable / Scanned QR Label Section */}
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--bg-parchment-highlight)',
            border: '1.5px solid var(--border-parchment-strong)',
            marginBottom: 18,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <strong style={{ fontSize: '0.88rem' }}>
              {isId
                ? 'Label QR Petak & Tautan Scan HP'
                : 'QR Plot Label & Mobile Scan Route'}
            </strong>
            <button
              type="button"
              className="btn-compact"
              onClick={() => setShowQrBox(!showQrBox)}
            >
              {showQrBox
                ? isId
                  ? 'Sembunyikan QR'
                  : 'Hide QR'
                : isId
                  ? 'Tampilkan QR'
                  : 'Show QR'}
            </button>
          </div>

          {showQrBox && (
            <div
              style={{
                marginTop: 12,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                textAlign: 'center',
              }}
            >
              <QrCodeSvg
                value={qrUrl}
                size={156}
                label={`Scannable QR label for ${plot.code}`}
              />
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  color: 'var(--ink-secondary)',
                  wordBreak: 'break-all',
                }}
              >
                {qrUrl}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-compact"
                  onClick={() => void copyQrLink()}
                >
                  <Copy size={14} weight="bold" aria-hidden="true" />
                  <span>{isId ? 'Salin Tautan' : 'Copy Scan Link'}</span>
                </button>
                <button
                  type="button"
                  className="btn-compact"
                  onClick={() => window.print()}
                >
                  <Printer size={14} weight="bold" aria-hidden="true" />
                  <span>{isId ? 'Cetak Label' : 'Print Label'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Active Crop Batch Calculator Summary */}
        {batch && metrics && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              background: 'var(--ink-dark)',
              color: 'var(--bg-parchment)',
              marginBottom: 18,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.76rem',
                  color: 'var(--accent-seafoam)',
                }}
              >
                BATCH {batch.batchCode} · {t(`stage_${batch.stage}`).toUpperCase()}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  {metrics.growthProgressPercent}% {isId ? 'Tumbuh' : 'Grown'}
                </span>
                {!isWorker && onEditBatch && (
                  <button
                    id="btn-edit-drawer-batch"
                    type="button"
                    className="btn-compact"
                    style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.72rem' }}
                    onClick={() => onEditBatch(batch)}
                  >
                    <PencilSimple size={12} weight="bold" aria-hidden="true" />
                    <span>{t('editBatchBtn')}</span>
                  </button>
                )}
              </div>
            </div>

            <div
              className="progress-track"
              style={{ background: 'rgba(255,255,255,0.16)', marginBottom: 10 }}
            >
              <div
                className="progress-fill"
                style={{ width: `${metrics.growthProgressPercent}%` }}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                fontSize: '0.8rem',
              }}
            >
              <div>
                <span style={{ color: '#84A5BC' }}>
                  {isId ? 'Tanam:' : 'Planted:'}
                </span>{' '}
                {formatDisplayDate(batch.plantedDate, language)}
              </div>
              <div>
                <span style={{ color: '#84A5BC' }}>
                  {isId ? 'Est. Panen:' : 'Est. Harvest:'}
                </span>{' '}
                <strong>{formatDisplayDate(metrics.estimatedHarvestDate, language)}</strong>
              </div>
              <div>
                <span style={{ color: '#84A5BC' }}>
                  {isId ? 'Sisa Hari:' : 'Countdown:'}
                </span>{' '}
                {metrics.daysRemaining <= 0
                  ? isId
                    ? 'Siap panen'
                    : 'Ready now'
                  : isId
                    ? `${metrics.daysRemaining} hari lagi`
                    : `${metrics.daysRemaining}d remaining`}
              </div>
              <div>
                <span style={{ color: '#84A5BC' }}>
                  {isId ? 'Pupuk Berikut:' : 'Next Feed:'}
                </span>{' '}
                <span style={{ color: 'var(--accent-amber)', fontWeight: 700 }}>
                  {formatShortDate(metrics.nextFertilizerDate, language)}
                </span>
              </div>
            </div>

            {batch.notes && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: '1px dashed rgba(255,255,255,0.18)',
                  fontSize: '0.8rem',
                  color: '#D7E3EC',
                }}
              >
                {batch.notes}
              </div>
            )}
          </div>
        )}

        {/* Bed Health Status Form */}
        <form
          onSubmit={(e) => void handleSaveTelemetry(e)}
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--bg-parchment-warm)',
            border: '1px solid var(--border-parchment-strong)',
            marginBottom: 18,
          }}
        >
          <strong style={{ display: 'block', marginBottom: 10, fontSize: '0.9rem' }}>
            {t('drawerBedStatusTitle')} ({plot.soilType} · {plot.irrigationMode})
          </strong>

          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="insp-health">
                {isId ? 'Kondisi Tanaman / Tanah' : 'Canopy / Soil Health'}
              </label>
              <select
                id="insp-health"
                className="form-select"
                style={{ minHeight: 38, padding: '6px 10px' }}
                value={healthStatus}
                onChange={(e) =>
                  setHealthStatus(e.target.value as PlotHealthStatus)
                }
              >
                <option value="thriving">{isId ? 'Sangat Subur' : 'Thriving'}</option>
                <option value="healthy">{isId ? 'Sehat' : 'Healthy'}</option>
                <option value="attention">{isId ? 'Perlu Perhatian' : 'Needs Attention'}</option>
                <option value="critical">{isId ? 'Kritis / Stres' : 'Critical Stress'}</option>
                <option value="fallow">{isId ? 'Kosong / Bera' : 'Fallow'}</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="btn-compact"
            style={{
              marginTop: 10,
              background: 'var(--ink-dark)',
              color: 'var(--bg-parchment)',
            }}
          >
            {t('drawerSaveBedBtn')}
          </button>
        </form>

        {/* Plot Log History */}
        <div>
          <strong style={{ display: 'block', marginBottom: 8, fontSize: '0.9rem' }}>
            {t('drawerRecentHistory')} · {plot.code}
          </strong>

          {harvestLogs.length === 0 && fertilizerLogs.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              {isId
                ? 'Belum ada catatan panen atau pemupukan di petak ini.'
                : 'No harvests or fertilizer applications logged on this bed yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {harvestLogs.slice(0, 4).map((h) => (
                <div
                  key={h.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--badge-seafoam-bg)',
                    fontSize: '0.8rem',
                  }}
                >
                  <strong>
                    {isId ? 'Panen' : 'Harvest'} · {h.weightKg.toFixed(1)} kg
                  </strong>{' '}
                  ({h.qualityGrade}) · {formatShortDate(h.harvestDate, language)} ·{' '}
                  {h.operatorName}
                </div>
              ))}
              {fertilizerLogs.slice(0, 4).map((f) => (
                <div
                  key={f.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--badge-amber-bg)',
                    fontSize: '0.8rem',
                  }}
                >
                  <strong>
                    {isId ? 'Pupuk' : 'Feed'} · {f.fertilizerType}
                  </strong>{' '}
                  ({f.dosage}) · {formatShortDate(f.appliedDate, language)} ·{' '}
                  {f.operatorName}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
