import React, { useState } from 'react';
import {
  PencilSimple,
  Plus,
  QrCode,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { CropBatch, Farm, FarmPlot, GridColorMode } from '../types/farm';
import { computeBatchMetrics } from '../utils/cropCalculator';

interface PlotGridMapProps {
  farm: Farm;
  plots: FarmPlot[];
  batchesById: Map<string, CropBatch>;
  onInspectPlot: (plotId: string) => void;
  onPlantInPlot: (plotId: string) => void;
  onShowPlotQr: (plotId: string) => void;
  onEditFarm?: () => void;
}

export const PlotGridMap: React.FC<PlotGridMapProps> = ({
  farm,
  plots,
  batchesById,
  onInspectPlot,
  onPlantInPlot,
  onShowPlotQr,
  onEditFarm,
}) => {
  const { snapshot, selectedPlotId, language, t, roleMode } = useFarmSync();
  const isId = language === 'id';
  const [colorMode, setColorMode] = useState<GridColorMode>('lifecycle');

  const resolveTileTone = (
    plot: FarmPlot,
    batch: CropBatch | undefined
  ): string => {
    if (!batch || plot.healthStatus === 'fallow') return 'fallow';
    const metrics = computeBatchMetrics(batch);

    if (colorMode === 'health') {
      if (plot.pestAlert || plot.healthStatus === 'critical') return 'tone-coral';
      if (plot.healthStatus === 'attention') return 'tone-amber';
      if (plot.healthStatus === 'thriving') return 'tone-seafoam';
      return '';
    }

    if (colorMode === 'progress') {
      if (metrics.growthProgressPercent >= 90) return 'tone-seafoam';
      if (metrics.growthProgressPercent >= 50) return 'tone-amber';
      return '';
    }

    // Default: lifecycle & upcoming alerts
    if (plot.pestAlert || batch.pestAlert) return 'tone-coral';
    if (batch.stage === 'ready_to_harvest' || metrics.isReadyWindow)
      return 'tone-seafoam';
    if (batch.stage === 'fertilizing_due' || metrics.isFertilizerDue)
      return 'tone-amber';
    return '';
  };

  return (
    <section
      className="ocean-panel-card plot-map-panel"
      aria-label={`${farm.name} Interactive Plot Grid Map`}
    >
      <div className="panel-header-row">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 className="panel-heading">
              {isId ? `Peta ${farm.plotPrefix}` : `${farm.plotPrefix} Grid Map`} · {farm.name}
            </h2>
            {onEditFarm && roleMode !== 'worker' && (
              <button
                id="btn-edit-active-farm"
                type="button"
                className="btn-ocean-ghost"
                style={{ minHeight: 32, padding: '3px 9px', fontSize: '0.74rem' }}
                onClick={onEditFarm}
              >
                <PencilSimple size={13} weight="bold" aria-hidden="true" />
                <span>{t('editFarmBtn')}</span>
              </button>
            )}
          </div>
          <p className="panel-subcopy">
            {farm.location} · {farm.gridRows}×{farm.gridCols} ·{' '}
            {isId
              ? 'Ketuk petak mana saja untuk melihat detail, QR, atau catat kerja lapangan.'
              : `Click any ${farm.plotPrefix.toLowerCase()} to inspect details, QR route, or log field work.`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="segmented-toggle" role="group" aria-label="Grid Color Coding Mode">
            <button
              id="grid-mode-lifecycle"
              type="button"
              className={`segmented-btn ${colorMode === 'lifecycle' ? 'active' : ''}`}
              onClick={() => setColorMode('lifecycle')}
            >
              {t('gridStatusMode')}
            </button>
            <button
              id="grid-mode-health"
              type="button"
              className={`segmented-btn ${colorMode === 'health' ? 'active' : ''}`}
              onClick={() => setColorMode('health')}
            >
              {t('gridHealthMode')}
            </button>
            <button
              id="grid-mode-progress"
              type="button"
              className={`segmented-btn ${colorMode === 'progress' ? 'active' : ''}`}
              onClick={() => setColorMode('progress')}
            >
              {t('gridProgressMode')}
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
          fontSize: '0.78rem',
          color: 'var(--text-on-ocean-muted)',
        }}
      >
        <span className="status-badge seafoam">
          {isId ? 'Siap Panen / Subur' : 'Ready / Thriving'}
        </span>
        <span className="status-badge amber">
          {isId ? 'Perlu Pupuk / Pantau' : 'Feed Due / Watch'}
        </span>
        <span className="status-badge coral">
          {isId ? 'Kondisi Kritis' : 'Critical Stress'}
        </span>
        <span className="status-badge subtle">
          {isId ? 'Masa Tumbuh' : 'Active Growing'}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            padding: '2px 8px',
            borderRadius: 6,
            border: '1px dashed var(--border-slate)',
          }}
        >
          {isId ? 'Garis Putus = Petak Kosong' : 'Dashed = Fallow / Available'}
        </span>
      </div>

      <div
        className="plot-grid-matrix"
        style={{
          gridTemplateColumns: `repeat(auto-fill, minmax(${
            farm.gridCols >= 4 ? '230px' : '260px'
          }, 1fr))`,
        }}
      >
        {plots.map((plot) => {
          const batch = plot.activeBatchId
            ? batchesById.get(plot.activeBatchId)
            : undefined;
          const metrics = batch ? computeBatchMetrics(batch) : null;
          const tileTone = resolveTileTone(plot, batch);
          const isSelected = selectedPlotId === plot.id;

          const presentCrew = snapshot.operators.filter(
            (op) => op.activePlotId === plot.id
          );

          return (
            <div
              key={plot.id}
              id={`plot-tile-${plot.id}`}
              role="button"
              tabIndex={0}
              aria-label={`${plot.code}: ${
                batch ? `${batch.cropName} (${t(`stage_${batch.stage}`)})` : t('gridFallowBed')
              }`}
              className={`plot-tile ${tileTone} ${isSelected ? 'selected' : ''}`}
              onClick={() => onInspectPlot(plot.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onInspectPlot(plot.id);
                }
              }}
            >
              <div className="plot-tile-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="plot-code-tag">{plot.code}</span>
                  {presentCrew.map((op) => (
                    <span
                      key={op.id}
                      title={`${op.name} · ${plot.code}`}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        backgroundColor: op.avatarColor,
                        color: '#102230',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.64rem',
                        fontWeight: 700,
                        display: 'inline-grid',
                        placeItems: 'center',
                        border: '1.5px solid #102230',
                      }}
                    >
                      {op.initials}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  aria-label={`Open QR label for ${plot.code}`}
                  title="Plot QR Code"
                  onClick={(e) => {
                    e.stopPropagation();
                    onShowPlotQr(plot.id);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 4,
                    color: batch ? 'var(--ink-secondary)' : 'var(--text-on-ocean-muted)',
                    display: 'inline-grid',
                    placeItems: 'center',
                  }}
                >
                  <QrCode size={18} weight="bold" aria-hidden="true" />
                </button>
              </div>

              {batch && metrics ? (
                <>
                  <div>
                    <div className="plot-crop-name">{batch.cropName}</div>
                    <div className="plot-variety-name">
                      {batch.variety} ·{' '}
                      <span style={{ fontFamily: 'var(--font-mono)' }}>
                        {batch.batchCode}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.73rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        marginBottom: 4,
                      }}
                    >
                      <span>
                        {metrics.growthProgressPercent}% {isId ? 'tumbuh' : 'grown'}
                      </span>
                      <span>
                        {metrics.daysRemaining <= 0
                          ? isId
                            ? 'Siap Panen!'
                            : 'Harvest Window!'
                          : isId
                            ? `${metrics.daysRemaining}h lagi`
                            : `${metrics.daysRemaining}d left`}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${
                          metrics.isFertilizerDue && !metrics.isReadyWindow
                            ? 'amber'
                            : ''
                        }`}
                        style={{ width: `${metrics.growthProgressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      flexWrap: 'wrap',
                    }}
                  >
                    {batch.stage === 'ready_to_harvest' || metrics.isReadyWindow ? (
                      <span className="status-badge seafoam">
                        <Sparkle size={12} weight="bold" aria-hidden="true" />
                        {t('gridReadyBadge')}
                      </span>
                    ) : batch.stage === 'fertilizing_due' || metrics.isFertilizerDue ? (
                      <span className="status-badge amber">
                        <WarningCircle size={12} weight="bold" aria-hidden="true" />
                        {t('gridFeedDueBadge')}
                      </span>
                    ) : (
                      <span className="status-badge subtle">
                        {t(`stage_${batch.stage}`)}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    flex: 1,
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: '0.82rem' }}>
                    {isId
                      ? `Kosong · ${plot.soilType} (${plot.sizeSqm} m²) · Siap ditanam`
                      : `Fallow ${plot.soilType} (${plot.sizeSqm} m²) · Ready for new planting`}
                  </div>
                  <button
                    type="button"
                    className="btn-ocean-ghost"
                    style={{ width: '100%', justifyContent: 'center', minHeight: 38 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlantInPlot(plot.id);
                    }}
                  >
                    <Plus size={15} weight="bold" aria-hidden="true" />
                    <span>{t('gridAssignBatch')}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
