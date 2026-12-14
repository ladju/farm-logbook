import React, { useMemo, useState } from 'react';
import {
  Basket,
  CalendarCheck,
  Calculator,
  ClockCountdown,
  Flask,
  PencilSimple,
  Plant,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { CropBatch, FarmPlot, FertilizerLog } from '../types/farm';
import {
  addDaysIso,
  computeBatchMetrics,
  diffDaysIso,
  formatDisplayDate,
  formatShortDate,
  inferCropFamily,
  todayIsoDate,
} from '../utils/cropCalculator';

interface HarvestCalculatorViewProps {
  farmId: string;
  plots: FarmPlot[];
  batches: CropBatch[];
  fertilizerLogs: FertilizerLog[];
  onQuickFertilizeBatch: (batch: CropBatch) => void;
  onQuickHarvestBatch: (batch: CropBatch) => void;
}

export const HarvestCalculatorView: React.FC<HarvestCalculatorViewProps> = ({
  farmId,
  plots,
  batches,
  fertilizerLogs,
  onQuickFertilizeBatch,
  onQuickHarvestBatch,
}) => {
  const { activeOperator, cropPresets, dispatchMutation, pushToast, language, t } =
    useFarmSync();
  const isId = language === 'id';
  const today = todayIsoDate();

  const firstPreset = cropPresets[0] ?? {
    cropName: 'Heirloom Tomato',
    variety: 'Crimson Tide',
    baseGrowthDays: 68,
    defaultTargetYieldKg: 45,
    fertilizerType: 'Kelp & Fish Emulsion 4-3-3',
    fertilizerDosage: '1.5 L drench',
    fertilizerIntervalDays: 14,
    seedQuantity: '36 starts',
  };

  // Interactive Calculator & New Batch Planner state
  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number>(0);
  const [cropName, setCropName] = useState<string>(firstPreset.cropName);
  const [variety, setVariety] = useState<string>(firstPreset.variety);
  const [plantedDate, setPlantedDate] = useState<string>(today);
  const [baseGrowthDays, setBaseGrowthDays] = useState<number>(
    firstPreset.baseGrowthDays
  );
  const [targetYieldKg, setTargetYieldKg] = useState<number>(
    firstPreset.defaultTargetYieldKg
  );
  const [fertilizerType, setFertilizerType] = useState<string>(
    firstPreset.fertilizerType
  );
  const [fertilizerDosage, setFertilizerDosage] = useState<string>(
    firstPreset.fertilizerDosage
  );
  const [fertilizerIntervalDays, setFertilizerIntervalDays] = useState<number>(
    firstPreset.fertilizerIntervalDays
  );

  const fallowPlots = useMemo(
    () => plots.filter((p) => p.activeBatchId === null),
    [plots]
  );
  const [targetPlotId, setTargetPlotId] = useState<string>(
    fallowPlots[0]?.id ?? plots[0]?.id ?? ''
  );

  // Inline Batch Schedule Editor state
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [editGrowthDays, setEditGrowthDays] = useState<number>(60);
  const [editIntervalDays, setEditIntervalDays] = useState<number>(14);
  const [editFertType, setEditFertType] = useState<string>('');
  const [editFertDosage, setEditFertDosage] = useState<string>('');
  const [editPlantedDate, setEditPlantedDate] = useState<string>(today);

  const applyPreset = (idx: number) => {
    setSelectedPresetIdx(idx);
    const p = cropPresets[idx];
    if (!p) return;
    setCropName(p.cropName);
    setVariety(p.variety);
    setBaseGrowthDays(p.baseGrowthDays);
    setTargetYieldKg(p.defaultTargetYieldKg);
    setFertilizerType(p.fertilizerType);
    setFertilizerDosage(p.fertilizerDosage);
    setFertilizerIntervalDays(p.fertilizerIntervalDays);
  };

  // Dynamic Calculator Forecast
  const forecast = useMemo(() => {
    const safeGrowth = Math.max(1, baseGrowthDays || 1);
    const safeInterval = Math.max(1, fertilizerIntervalDays || 1);
    const estHarvest = addDaysIso(plantedDate, safeGrowth);
    const daysLeft = diffDaysIso(today, estHarvest);
    const elapsed = Math.max(0, diffDaysIso(plantedDate, today));
    const progress = Math.min(100, Math.round((elapsed / safeGrowth) * 100));

    const feedDates: string[] = [];
    for (let day = safeInterval; day < safeGrowth; day += safeInterval) {
      feedDates.push(addDaysIso(plantedDate, day));
      if (feedDates.length >= 8) break;
    }
    const nextFeed =
      feedDates.find((d) => diffDaysIso(today, d) >= 0) ??
      addDaysIso(plantedDate, safeInterval);

    return {
      estHarvest,
      daysLeft,
      progress,
      feedDates,
      nextFeed,
      totalFeeds: feedDates.length,
    };
  }, [plantedDate, baseGrowthDays, fertilizerIntervalDays, today]);

  const handlePlantCalculatedBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenPlot =
      plots.find((p) => p.id === targetPlotId) ?? fallowPlots[0] ?? plots[0];
    if (!chosenPlot) return;

    const batchNum = 100 + batches.length + 1;
    const prefix = chosenPlot.code.replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase();
    const newBatch: CropBatch = {
      id: `batch-${Date.now()}`,
      farmId,
      plotId: chosenPlot.id,
      batchCode: `${prefix}-${batchNum}`,
      cropName: cropName.trim() || 'Custom Crop',
      variety: variety.trim() || 'Field Selection',
      stage: diffDaysIso(today, plantedDate) > 0 ? 'to_plant' : 'growing',
      plantedDate,
      baseGrowthDays: Math.max(1, baseGrowthDays),
      targetYieldKg: Math.max(1, targetYieldKg),
      seedQuantity: 'Standard bed density',
      fertilizerType: fertilizerType.trim() || 'Balanced Organic Feed',
      fertilizerDosage: fertilizerDosage.trim() || '1.0 L drench',
      fertilizerIntervalDays: Math.max(1, fertilizerIntervalDays),
      lastFertilizedDate: null,
      pestAlert: false,
      notes: isId
        ? `Dijadwalkan via Kalkulator · Est. panen ${forecast.estHarvest}`
        : `Planned via Harvest Calculator · Est. harvest ${forecast.estHarvest}`,
      assignedOperatorId: activeOperator.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dispatchMutation({ type: 'CREATE_BATCH', batch: newBatch }, farmId);
    pushToast(
      isId
        ? `${newBatch.cropName} ditanam di ${chosenPlot.code} (Panen ${formatShortDate(
            forecast.estHarvest,
            language
          )})`
        : `Assigned ${newBatch.cropName} to ${chosenPlot.code} (Harvest ${formatShortDate(
            forecast.estHarvest,
            language
          )})`,
      'seafoam'
    );
  };

  const plotsById = useMemo(() => new Map(plots.map((p) => [p.id, p])), [plots]);

  const sortedActiveBatches = useMemo(() => {
    return [...batches]
      .filter((b) => b.stage !== 'harvested')
      .sort((a, b) => {
        const ma = computeBatchMetrics(a, today);
        const mb = computeBatchMetrics(b, today);
        return (
          Math.min(ma.daysRemaining, ma.daysUntilFertilizer) -
          Math.min(mb.daysRemaining, mb.daysUntilFertilizer)
        );
      });
  }, [batches, today]);

  const startEditingBatch = (b: CropBatch) => {
    setEditingBatchId(b.id);
    setEditPlantedDate(b.plantedDate);
    setEditGrowthDays(b.baseGrowthDays);
    setEditIntervalDays(b.fertilizerIntervalDays);
    setEditFertType(b.fertilizerType);
    setEditFertDosage(b.fertilizerDosage);
  };

  const saveEditedSchedule = async (b: CropBatch) => {
    await dispatchMutation({
      type: 'UPDATE_BATCH_SCHEDULE',
      batchId: b.id,
      plantedDate: editPlantedDate,
      baseGrowthDays: Math.max(1, editGrowthDays),
      targetYieldKg: b.targetYieldKg,
      fertilizerType: editFertType,
      fertilizerDosage: editFertDosage,
      fertilizerIntervalDays: Math.max(1, editIntervalDays),
      notes: b.notes,
    });
    setEditingBatchId(null);
    pushToast(
      isId
        ? `Jadwal panen & pupuk ${b.cropName} diperbarui`
        : `Updated harvest & fertilizer cadence for ${b.cropName}`,
      'seafoam'
    );
  };

  const calcTargetPlot = plots.find((p) => p.id === targetPlotId);
  const calcPrevHist = calcTargetPlot?.cropHistory?.[0] ?? null;
  const calcFamily = inferCropFamily(cropName);
  const calcRotationClash =
    Boolean(calcPrevHist) &&
    calcFamily !== 'General' &&
    calcPrevHist!.family === calcFamily;

  const ganttData = useMemo(() => {
    const items = sortedActiveBatches.map((batch) => {
      const m = computeBatchMetrics(batch, today);
      return {
        batch,
        plotCode: plotsById.get(batch.plotId)?.code ?? 'Plot',
        startIso: batch.plantedDate,
        endIso: m.estimatedHarvestDate,
        metrics: m,
      };
    });
    if (items.length === 0) return null;
    let minIso = today;
    let maxIso = addDaysIso(today, 30);
    for (const it of items) {
      if (diffDaysIso(minIso, it.startIso) < 0) minIso = it.startIso;
      if (diffDaysIso(maxIso, it.endIso) > 0) maxIso = it.endIso;
    }
    const spanDays = Math.max(14, diffDaysIso(minIso, maxIso));
    const todayPct = Math.min(
      98,
      Math.max(2, (diffDaysIso(minIso, today) / spanDays) * 100)
    );
    return { items, minIso, maxIso, spanDays, todayPct };
  }, [sortedActiveBatches, plotsById, today]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Mini Visual Planting & Harvest Timeline (Gantt) */}
      {ganttData && (
        <section
          id="mini-gantt-card"
          className="parchment-card"
          style={{ padding: 20 }}
          aria-label={t('ganttTitle')}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div>
              <h2
                className="panel-heading"
                style={{ color: 'var(--ink-dark)', fontSize: '1.05rem', margin: 0 }}
              >
                📅 {t('ganttTitle')}
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                {formatShortDate(ganttData.minIso, language)} →{' '}
                {formatShortDate(ganttData.maxIso, language)} ·{' '}
                {ganttData.items.length} {isId ? 'batch aktif' : 'active batches'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: '0.72rem' }}>
              <span className="status-badge seafoam">{t('stage_ready_to_harvest')}</span>
              <span className="status-badge amber">{t('stage_fertilizing_due')}</span>
            </div>
          </div>

          <div className="gantt-wrap">
            {ganttData.items.map(({ batch, plotCode, startIso, endIso, metrics }) => {
              const leftPct = Math.max(
                0,
                (diffDaysIso(ganttData.minIso, startIso) / ganttData.spanDays) * 100
              );
              const widthPct = Math.max(
                8,
                Math.min(
                  100 - leftPct,
                  (diffDaysIso(startIso, endIso) / ganttData.spanDays) * 100
                )
              );
              const barColor =
                batch.stage === 'ready_to_harvest'
                  ? 'var(--accent-seafoam)'
                  : metrics.isFertilizerDue
                    ? 'var(--accent-amber)'
                    : '#7CC6FE';

              return (
                <div key={batch.id} className="gantt-row">
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {plotCode} · {batch.cropName}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.68rem',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {formatShortDate(endIso, language)}
                    </div>
                  </div>
                  <div className="gantt-track">
                    <div
                      className="gantt-today-line"
                      style={{ left: `${ganttData.todayPct}%` }}
                    />
                    <div
                      className="gantt-bar"
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        background: barColor,
                      }}
                      title={`${batch.cropName}: ${formatShortDate(startIso, language)} → ${formatShortDate(endIso, language)}`}
                    >
                      {metrics.growthProgressPercent}%
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Floating TODAY tag aligned above right track column */}
            <div className="gantt-row" style={{ position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' }}>
              <div />
              <div style={{ position: 'relative', height: 18 }}>
                <span
                  className="gantt-today-tag"
                  style={{ left: `${ganttData.todayPct}%` }}
                >
                  {t('ganttToday')}
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Interactive Harvest & Fertilizer Calculator Card */}
      <section
        className="parchment-card"
        style={{ padding: 24 }}
        aria-label={t('calcHeaderTitle')}
      >
        <div className="modal-header" style={{ marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calculator size={22} weight="bold" aria-hidden="true" />
              <h2 className="panel-heading" style={{ color: 'var(--ink-dark)' }}>
                {t('calcHeaderTitle')}
              </h2>
            </div>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: '0.86rem',
                color: 'var(--ink-secondary)',
              }}
            >
              {t('calcHeaderSub')}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {cropPresets.map((preset, idx) => (
              <button
                key={preset.id ?? `${preset.cropName}-${preset.variety}-${idx}`}
                type="button"
                className="btn-compact"
                style={{
                  background:
                    selectedPresetIdx === idx
                      ? 'var(--ink-dark)'
                      : 'var(--bg-parchment-highlight)',
                  color:
                    selectedPresetIdx === idx
                      ? 'var(--bg-parchment)'
                      : 'var(--ink-dark)',
                }}
                onClick={() => applyPreset(idx)}
              >
                {preset.cropName}
              </button>
            ))}
          </div>
        </div>

        <div className="analytics-grid-2col">
          <form onSubmit={(e) => void handlePlantCalculatedBatch(e)}>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="calc-crop-name">
                  {isId ? 'Jenis Tanaman' : 'Crop Species'}
                </label>
                <input
                  id="calc-crop-name"
                  className="form-input"
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-variety">
                  {isId ? 'Varietas / Kultivar' : 'Cultivar / Variety'}
                </label>
                <input
                  id="calc-variety"
                  className="form-input"
                  value={variety}
                  onChange={(e) => setVariety(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-planted-date">
                  {isId ? 'Tanggal Tanam' : 'Planting Date'}
                </label>
                <input
                  id="calc-planted-date"
                  type="date"
                  className="form-input"
                  value={plantedDate}
                  onChange={(e) => setPlantedDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-growth-days">
                  {isId ? 'Lama Tumbuh (Hari)' : 'Base Growth Days'}
                </label>
                <input
                  id="calc-growth-days"
                  type="number"
                  min={7}
                  max={365}
                  className="form-input"
                  value={baseGrowthDays}
                  onChange={(e) => setBaseGrowthDays(Number(e.target.value))}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-fert-type">
                  {isId ? 'Formula Pupuk' : 'Fertilizer Formula'}
                </label>
                <input
                  id="calc-fert-type"
                  className="form-input"
                  value={fertilizerType}
                  onChange={(e) => setFertilizerType(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-fert-dosage">
                  {isId ? 'Dosis & Interval (Hari)' : 'Dosage & Interval (Days)'}
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 92px', gap: 8 }}>
                  <input
                    id="calc-fert-dosage"
                    className="form-input"
                    value={fertilizerDosage}
                    onChange={(e) => setFertilizerDosage(e.target.value)}
                    placeholder="1.5 L drench"
                    required
                  />
                  <input
                    id="calc-fert-interval"
                    aria-label="Fertilizer Interval in Days"
                    type="number"
                    min={2}
                    max={90}
                    className="form-input"
                    value={fertilizerIntervalDays}
                    onChange={(e) =>
                      setFertilizerIntervalDays(Number(e.target.value))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-target-plot">
                  {isId ? 'Petak Tujuan' : 'Target Plot / Bed'}
                </label>
                <select
                  id="calc-target-plot"
                  className="form-select"
                  value={targetPlotId}
                  onChange={(e) => setTargetPlotId(e.target.value)}
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}{' '}
                      {p.activeBatchId
                        ? isId
                          ? '(Terisi — Ganti)'
                          : '(Occupied — Replace)'
                        : isId
                          ? '(Kosong — Siap)'
                          : '(Fallow — Ready)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="calc-target-yield">
                  {isId ? 'Target Hasil Panen (kg)' : 'Expected Yield (kg)'}
                </label>
                <input
                  id="calc-target-yield"
                  type="number"
                  min={1}
                  step="any"
                  className="form-input"
                  value={targetYieldKg}
                  onChange={(e) => setTargetYieldKg(Number(e.target.value))}
                />
              </div>
            </div>

            {calcRotationClash && calcPrevHist && (
              <div
                id="calc-rot-advisory"
                className="advisory-box"
                role="status"
                style={{ marginTop: 12 }}
              >
                <strong>⚠️ {t('rotationWarnTitle')}:</strong>{' '}
                {isId
                  ? `${calcTargetPlot?.code} sebelumnya ditanami ${calcPrevHist.cropName} (${calcPrevHist.family}). Pertimbangkan rotasi ke famili berbeda.`
                  : `${calcTargetPlot?.code} previously grew ${calcPrevHist.cropName} (${calcPrevHist.family}). Consider rotating to a different botanical family.`}
              </div>
            )}

            <div style={{ marginTop: 16 }}>
              <button
                id="btn-deploy-calculated-batch"
                type="submit"
                className="btn-tactile seafoam"
              >
                <Plant size={18} weight="bold" aria-hidden="true" />
                <span>{t('calcDeployBtn')}</span>
              </button>
            </div>
          </form>

          {/* Computed Forecast Readout */}
          <div
            className="ocean-panel-card"
            style={{
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.74rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: 'var(--accent-seafoam)',
                  marginBottom: 6,
                }}
              >
                {isId ? 'Hasil Simulasi Jadwal Tanam' : 'Computed Expedition Forecast'}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: 'rgba(11, 29, 44, 0.7)',
                    border: '1px solid var(--border-slate)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-on-ocean-muted)',
                    }}
                  >
                    {isId ? 'Perkiraan Tanggal Panen' : 'Estimated Harvest Date'}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      color: 'var(--accent-seafoam)',
                    }}
                  >
                    {formatDisplayDate(forecast.estHarvest, language)}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.78rem',
                      marginTop: 4,
                    }}
                  >
                    {forecast.daysLeft <= 0
                      ? isId
                        ? 'Siap panen sekarang'
                        : 'Ready for harvest now'
                      : isId
                        ? `${forecast.daysLeft} hari tersisa`
                        : `${forecast.daysLeft} days remaining`}
                  </div>
                </div>

                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: 'rgba(11, 29, 44, 0.7)',
                    border: '1px solid var(--border-slate)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-on-ocean-muted)',
                    }}
                  >
                    {isId ? 'Jadwal Pupuk Berikutnya' : 'Next Scheduled Feed'}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      color: 'var(--accent-amber)',
                    }}
                  >
                    {formatDisplayDate(forecast.nextFeed, language)}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.78rem',
                      marginTop: 4,
                    }}
                  >
                    {isId
                      ? `Tiap ${fertilizerIntervalDays}h · ${forecast.totalFeeds} kali pupuk`
                      : `Every ${fertilizerIntervalDays}d · ${forecast.totalFeeds} total feeds`}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                  marginBottom: 6,
                }}
              >
                <span>{isId ? 'Simulasi Progres Tumbuh' : 'Simulated Growth Progress'}</span>
                <span>{forecast.progress}%</span>
              </div>
              <div
                className="progress-track"
                style={{ background: 'rgba(255,255,255,0.12)', height: 10 }}
              >
                <div
                  className="progress-fill"
                  style={{ width: `${forecast.progress}%` }}
                />
              </div>
            </div>

            <div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.74rem',
                  color: 'var(--text-on-ocean-muted)',
                  marginBottom: 8,
                }}
              >
                {isId
                  ? `Jadwal Pemupukan Terencana (${fertilizerDosage}):`
                  : `Scheduled Nutrient Milestones (${fertilizerDosage}):`}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {forecast.feedDates.map((fd, i) => (
                  <span
                    key={fd}
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.73rem',
                      padding: '4px 8px',
                      borderRadius: 6,
                      background: 'rgba(244, 162, 54, 0.16)',
                      border: '1px solid rgba(244, 162, 54, 0.45)',
                      color: '#FFE3B3',
                    }}
                  >
                    #{i + 1} {formatShortDate(fd, language)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Active Batch Countdown & Fertilizer Schedule Tracker */}
      <section
        className="ocean-panel-card"
        style={{ padding: 22 }}
        aria-label={isId ? 'Hitung Mundur Panen & Jadwal Pupuk' : 'Active Crop Schedules and Fertilizer Alerts'}
      >
        <div className="panel-header-row">
          <div>
            <h3 className="panel-heading">
              {isId
                ? 'Hitung Mundur Panen & Radar Pemupukan Aktif'
                : 'Live Batch Harvest Countdowns & Nutrient Radar'}
            </h3>
            <p className="panel-subcopy">
              {isId
                ? 'Diurutkan otomatis berdasarkan jadwal pupuk atau panen terdekat. Catat pemupukan dalam 1 ketukan.'
                : 'Automatically ordered by nearest fertilization alert or harvest window. Log feedings in one tap to advance recurring schedules.'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {sortedActiveBatches.map((batch) => {
            const metrics = computeBatchMetrics(batch, today);
            const plot = plotsById.get(batch.plotId);
            const history = fertilizerLogs.filter((f) => f.batchId === batch.id);
            const isEditing = editingBatchId === batch.id;

            return (
              <article
                key={batch.id}
                className="parchment-card"
                style={{ padding: 16 }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className="plot-code-tag">
                      {plot?.code ?? 'Plot'} · {batch.batchCode}
                    </span>
                    <strong
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '1.05rem',
                      }}
                    >
                      {batch.cropName} — {batch.variety}
                    </strong>
                    <span className="status-badge subtle">
                      {t(`stage_${batch.stage}`)}
                    </span>
                    {metrics.isReadyWindow && (
                      <span className="status-badge seafoam">
                        <CalendarCheck size={13} weight="bold" aria-hidden="true" />
                        {isId ? 'Siap Panen' : 'Harvest Window'}
                      </span>
                    )}
                    {metrics.isFertilizerDue && (
                      <span className="status-badge amber">
                        <ClockCountdown size={13} weight="bold" aria-hidden="true" />
                        {metrics.daysUntilFertilizer < 0
                          ? isId
                            ? `Pupuk Telat ${Math.abs(metrics.daysUntilFertilizer)}h`
                            : `Feed Overdue ${Math.abs(metrics.daysUntilFertilizer)}d`
                          : isId
                            ? 'Waktunya Pupuk'
                            : 'Feed Due Now'}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-compact btn-adjust-cadence"
                      onClick={() =>
                        isEditing ? setEditingBatchId(null) : startEditingBatch(batch)
                      }
                    >
                      <PencilSimple size={14} weight="bold" aria-hidden="true" />
                      <span>
                        {isEditing
                          ? isId
                            ? 'Batal'
                            : 'Cancel'
                          : isId
                            ? 'Atur Jadwal'
                            : 'Adjust Cadence'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn-compact"
                      style={{
                        background: 'var(--badge-amber-bg)',
                        borderColor: 'var(--accent-amber)',
                      }}
                      onClick={() => onQuickFertilizeBatch(batch)}
                    >
                      <Flask size={14} weight="bold" aria-hidden="true" />
                      <span>{t('qlFertilizer')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-compact"
                      style={{
                        background: 'var(--badge-seafoam-bg)',
                        borderColor: 'var(--accent-seafoam)',
                      }}
                      onClick={() => onQuickHarvestBatch(batch)}
                    >
                      <Basket size={14} weight="bold" aria-hidden="true" />
                      <span>{t('qlHarvest')}</span>
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 12,
                      borderTop: '1px dashed var(--border-parchment)',
                    }}
                  >
                    <div className="form-grid">
                      <div className="form-field">
                        <label className="form-label">
                          {isId ? 'Tanggal Tanam' : 'Planted Date'}
                        </label>
                        <input
                          type="date"
                          className="form-input"
                          value={editPlantedDate}
                          onChange={(e) => setEditPlantedDate(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label">
                          {isId ? 'Lama Tumbuh (Hari)' : 'Base Growth Days'}
                        </label>
                        <input
                          type="number"
                          min={5}
                          className="form-input"
                          value={editGrowthDays}
                          onChange={(e) =>
                            setEditGrowthDays(Number(e.target.value))
                          }
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label">
                          {isId ? 'Jenis Pupuk' : 'Fertilizer Type'}
                        </label>
                        <input
                          className="form-input"
                          value={editFertType}
                          onChange={(e) => setEditFertType(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label">
                          {isId ? 'Dosis & Interval (Hari)' : 'Dosage & Interval (Days)'}
                        </label>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 90px',
                            gap: 8,
                          }}
                        >
                          <input
                            className="form-input"
                            value={editFertDosage}
                            onChange={(e) => setEditFertDosage(e.target.value)}
                          />
                          <input
                            type="number"
                            min={2}
                            className="form-input"
                            value={editIntervalDays}
                            onChange={(e) =>
                              setEditIntervalDays(Number(e.target.value))
                            }
                          />
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn-tactile seafoam btn-save-schedule"
                        onClick={() => void saveEditedSchedule(batch)}
                      >
                        {isId ? 'Simpan Jadwal Baru' : 'Save Updated Schedule'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      marginTop: 12,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: 12,
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ink-secondary)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {isId ? 'Tanam' : 'Planted'}{' '}
                        {formatShortDate(batch.plantedDate, language)} ·{' '}
                        {batch.baseGrowthDays}{isId ? 'h siklus' : 'd cycle'}
                      </div>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.92rem',
                          marginTop: 2,
                        }}
                      >
                        {isId ? 'Est. Panen:' : 'Est. Harvest:'}{' '}
                        {formatDisplayDate(metrics.estimatedHarvestDate, language)} (
                        {metrics.daysRemaining <= 0
                          ? isId
                            ? 'Siap sekarang'
                            : 'Due now'
                          : isId
                            ? `${metrics.daysRemaining}h lagi`
                            : `${metrics.daysRemaining}d left`}
                        )
                      </div>
                    </div>

                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          marginBottom: 4,
                        }}
                      >
                        <span>
                          {isId ? `Hari ${metrics.elapsedDays}` : `Day ${metrics.elapsedDays}`}
                        </span>
                        <span>{metrics.growthProgressPercent}%</span>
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
                        fontSize: '0.8rem',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      <div>
                        <strong style={{ color: 'var(--ink-dark)' }}>
                          {batch.fertilizerType}
                        </strong>{' '}
                        ({batch.fertilizerDosage})
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
                        {isId ? `Tiap ${batch.fertilizerIntervalDays}h` : `Every ${batch.fertilizerIntervalDays}d`} ·{' '}
                        {isId ? 'Berikut:' : 'Next:'}{' '}
                        {formatShortDate(metrics.nextFertilizerDate, language)} ·{' '}
                        {history.length} {isId ? 'tercatat' : 'logged'}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
