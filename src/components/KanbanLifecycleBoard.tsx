import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Basket,
  Flask,
  Plus,
  QrCode,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { CropBatch, CropStage, FarmPlot } from '../types/farm';
import {
  computeBatchMetrics,
  formatShortDate,
  STAGE_LABELS,
  STAGE_ORDER,
} from '../utils/cropCalculator';

interface KanbanLifecycleBoardProps {
  batches: CropBatch[];
  plotsById: Map<string, FarmPlot>;
  onInspectPlot: (plotId: string) => void;
  onQuickFertilizeBatch: (batch: CropBatch) => void;
  onQuickHarvestBatch: (batch: CropBatch) => void;
  onShowPlotQr: (plotId: string) => void;
  onOpenNewBatch: () => void;
}

const STAGE_DOT_COLORS: Record<CropStage, string> = {
  to_plant: '#84A5BC',
  growing: '#3CA6E0',
  fertilizing_due: '#F4A236',
  ready_to_harvest: '#2EC4B6',
  harvested: '#A4B8C4',
};

export const KanbanLifecycleBoard: React.FC<KanbanLifecycleBoardProps> = ({
  batches,
  plotsById,
  onInspectPlot,
  onQuickFertilizeBatch,
  onQuickHarvestBatch,
  onShowPlotQr,
  onOpenNewBatch,
}) => {
  const { dispatchMutation, pushToast, language, t } = useFarmSync();
  const isId = language === 'id';
  const [draggedBatchId, setDraggedBatchId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CropStage | null>(null);

  const moveBatchToStage = async (batch: CropBatch, targetStage: CropStage) => {
    if (batch.stage === targetStage) return;
    await dispatchMutation({
      type: 'MOVE_BATCH_STAGE',
      batchId: batch.id,
      stage: targetStage,
    });
    pushToast(
      isId
        ? `${batch.cropName} (${batch.batchCode}) → ${t(`stage_${targetStage}`)}`
        : `Moved ${batch.cropName} (${batch.batchCode}) → ${t(`stage_${targetStage}`)}`,
      targetStage === 'ready_to_harvest'
        ? 'seafoam'
        : targetStage === 'fertilizing_due'
          ? 'amber'
          : 'seafoam'
    );
  };

  return (
    <section aria-label="Crop Lifecycle Kanban Board">
      <div className="panel-header-row">
        <div>
          <h2 className="panel-heading">{t('kanbanTitle')}</h2>
          <p className="panel-subcopy">{t('kanbanSubcopy')}</p>
        </div>
        <button
          id="btn-kanban-new-batch"
          type="button"
          className="btn-tactile seafoam"
          onClick={onOpenNewBatch}
        >
          <Plus size={18} weight="bold" aria-hidden="true" />
          <span>{t('kanbanNewBatch')}</span>
        </button>
      </div>

      <div className="kanban-board">
        {STAGE_ORDER.map((stage, stageIdx) => {
          const columnBatches = batches.filter((b) => b.stage === stage);
          const isDropTarget = dragOverStage === stage;

          return (
            <div
              key={stage}
              id={`kanban-col-${stage}`}
              className={`kanban-column ${isDropTarget ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverStage !== stage) setDragOverStage(stage);
              }}
              onDragLeave={() => {
                if (dragOverStage === stage) setDragOverStage(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStage(null);
                const id = e.dataTransfer.getData('text/plain') || draggedBatchId;
                const found = batches.find((b) => b.id === id);
                if (found) {
                  void moveBatchToStage(found, stage);
                }
                setDraggedBatchId(null);
              }}
            >
              <div className="kanban-col-header">
                <span className="kanban-col-title">
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: STAGE_DOT_COLORS[stage],
                    }}
                    aria-hidden="true"
                  />
                  {t(`stage_${stage}`)}
                </span>
                <span className="tab-count-chip">{columnBatches.length}</span>
              </div>

              {columnBatches.length === 0 && (
                <div
                  style={{
                    padding: '22px 12px',
                    textAlign: 'center',
                    borderRadius: 8,
                    border: '1.5px dashed var(--border-slate)',
                    color: 'var(--text-on-ocean-subtle)',
                    fontSize: '0.82rem',
                  }}
                >
                  {t('kanbanDropHint')}
                </div>
              )}

              {columnBatches.map((batch) => {
                const plot = plotsById.get(batch.plotId);
                const metrics = computeBatchMetrics(batch);
                const prevStage = stageIdx > 0 ? STAGE_ORDER[stageIdx - 1] : null;
                const nextStage =
                  stageIdx < STAGE_ORDER.length - 1
                    ? STAGE_ORDER[stageIdx + 1]
                    : null;

                return (
                  <article
                    key={batch.id}
                    id={`kanban-card-${batch.id}`}
                    draggable
                    onDragStart={(e) => {
                      setDraggedBatchId(batch.id);
                      e.dataTransfer.setData('text/plain', batch.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedBatchId(null);
                      setDragOverStage(null);
                    }}
                    className="parchment-card kanban-card"
                  >
                    <div className="kanban-card-top">
                      <button
                        type="button"
                        className="plot-code-tag"
                        style={{ border: 'none' }}
                        onClick={() => onInspectPlot(batch.plotId)}
                        title={isId ? 'Lihat detail petak' : 'Inspect plot details'}
                      >
                        {plot?.code ?? 'Plot'} · {batch.batchCode}
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          aria-label={`QR Label for ${batch.cropName}`}
                          onClick={() => onShowPlotQr(batch.plotId)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 3,
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          <QrCode size={17} weight="bold" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div
                      onClick={() => onInspectPlot(batch.plotId)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: '1rem',
                          color: 'var(--ink-dark)',
                        }}
                      >
                        {batch.cropName}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                        {batch.variety}
                      </div>
                    </div>

                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: 'var(--ink-secondary)',
                          marginBottom: 4,
                        }}
                      >
                        <span>{metrics.growthProgressPercent}%</span>
                        <span>
                          {isId ? 'Panen' : 'Est.'}{' '}
                          {formatShortDate(metrics.estimatedHarvestDate, language)}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className={`progress-fill ${
                            metrics.isFertilizerDue && stage !== 'ready_to_harvest'
                              ? 'amber'
                              : ''
                          }`}
                          style={{ width: `${metrics.growthProgressPercent}%` }}
                        />
                      </div>
                    </div>

                    {stage !== 'harvested' && (
                      <div
                        style={{
                          fontSize: '0.76rem',
                          fontFamily: 'var(--font-mono)',
                          padding: '5px 8px',
                          borderRadius: 6,
                          background: metrics.isFertilizerDue
                            ? 'var(--badge-amber-bg)'
                            : 'var(--bg-parchment-warm)',
                          color: metrics.isFertilizerDue
                            ? 'var(--badge-amber-ink)'
                            : 'var(--ink-secondary)',
                          fontWeight: 600,
                        }}
                      >
                        {metrics.daysUntilFertilizer < 0
                          ? isId
                            ? `Pupuk telat ${Math.abs(metrics.daysUntilFertilizer)}h`
                            : `Feed overdue by ${Math.abs(metrics.daysUntilFertilizer)}d`
                          : metrics.daysUntilFertilizer === 0
                            ? isId
                              ? 'Jadwal pupuk hari ini'
                              : 'Fertilizer scheduled today'
                            : isId
                              ? `Pupuk berikutnya ${metrics.daysUntilFertilizer}h`
                              : `Next feed in ${metrics.daysUntilFertilizer}d`}
                      </div>
                    )}

                    <div className="kanban-card-actions">
                      <div style={{ display: 'flex', gap: 4 }}>
                        {stage !== 'harvested' && (
                          <button
                            type="button"
                            className="btn-compact"
                            onClick={() => onQuickFertilizeBatch(batch)}
                            title={isId ? 'Catat pemupukan' : 'Log fertilizer application'}
                          >
                            <Flask size={13} weight="bold" aria-hidden="true" />
                            <span>{isId ? 'Pupuk' : 'Feed'}</span>
                          </button>
                        )}
                        {stage !== 'to_plant' && (
                          <button
                            type="button"
                            className="btn-compact"
                            style={{
                              background: 'var(--badge-seafoam-bg)',
                              borderColor: '#2EC4B6',
                            }}
                            onClick={() => onQuickHarvestBatch(batch)}
                            title={isId ? 'Catat berat panen' : 'Log harvest weight'}
                          >
                            <Basket size={13} weight="bold" aria-hidden="true" />
                            <span>{isId ? 'Panen' : 'Pick'}</span>
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn-compact"
                          disabled={!prevStage}
                          aria-label={
                            prevStage
                              ? `Move ${batch.cropName} back to ${STAGE_LABELS[prevStage]}`
                              : 'At first stage'
                          }
                          onClick={() => prevStage && void moveBatchToStage(batch, prevStage)}
                        >
                          <ArrowLeft size={13} weight="bold" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn-compact"
                          disabled={!nextStage}
                          aria-label={
                            nextStage
                              ? `Advance ${batch.cropName} to ${STAGE_LABELS[nextStage]}`
                              : 'Already harvested'
                          }
                          onClick={() => nextStage && void moveBatchToStage(batch, nextStage)}
                        >
                          <ArrowRight size={13} weight="bold" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
};
