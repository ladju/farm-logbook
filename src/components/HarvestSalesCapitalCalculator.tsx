import React, { useMemo, useState } from 'react';
import { Calculator, FloppyDisk } from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import {
  displayUnitToUsd,
  usdToDisplayUnit,
} from '../i18n/translations';
import type {
  CropBatch,
  ExpenseCategory,
  ExpenseEntry,
  Farm,
  HarvestLog,
} from '../types/farm';
import { todayIsoDate } from '../utils/cropCalculator';

interface HarvestSalesCapitalCalculatorProps {
  farm: Farm;
  batches: CropBatch[];
  harvestLogs: HarvestLog[];
  expenses: ExpenseEntry[];
  onSavedToLedger?: () => void;
}

interface CapitalSimulatorValues {
  gradeAKg: number;
  gradeAPriceUsd: number;
  gradeBKg: number;
  gradeBPriceUsd: number;
  gradeCKg: number;
  gradeCPriceUsd: number;
  capSeedsUsd: number;
  capFertUsd: number;
  capPestUsd: number;
  capLaborUsd: number;
  capUtilUsd: number;
  capToolsUsd: number;
}

function deriveValuesFromSource(
  sourceId: string,
  batches: CropBatch[],
  harvestLogs: HarvestLog[],
  expenses: ExpenseEntry[]
): CapitalSimulatorValues {
  const harvests =
    sourceId === 'farm'
      ? harvestLogs
      : harvestLogs.filter((h) => h.batchId === sourceId);

  let gAKg = 0;
  let gARev = 0;
  let gBKg = 0;
  let gBRev = 0;
  let gCKg = 0;
  let gCRev = 0;

  for (const h of harvests) {
    const status = h.saleStatus ?? 'paid';
    const countsAsRevenue = status !== 'stock' && status !== 'loss';
    const rev = countsAsRevenue ? h.saleValueUsd : 0;
    if (h.qualityGrade === 'Grade A') {
      gAKg += h.weightKg;
      gARev += rev;
    } else if (h.qualityGrade === 'Grade B') {
      gBKg += h.weightKg;
      gBRev += rev;
    } else {
      gCKg += h.weightKg;
      gCRev += rev;
    }
  }

  if (sourceId !== 'farm' && gAKg + gBKg + gCKg === 0) {
    const targetBatch = batches.find((b) => b.id === sourceId);
    if (targetBatch) {
      gAKg = Math.round(targetBatch.targetYieldKg * 0.8);
      gBKg = Math.round(targetBatch.targetYieldKg * 0.2);
    }
  }

  const batchCount = Math.max(1, batches.length);
  const caps: Record<ExpenseCategory, number> = {
    seeds: 0,
    fertilizers: 0,
    pesticides: 0,
    labor: 0,
    utilities: 0,
    tools: 0,
  };

  for (const e of expenses) {
    if (sourceId === 'farm') {
      caps[e.category] += e.amountUsd;
    } else if (e.batchId === sourceId) {
      caps[e.category] += e.amountUsd;
    } else if (!e.batchId) {
      caps[e.category] += e.amountUsd / batchCount;
    }
  }

  return {
    gradeAKg: Number(gAKg.toFixed(1)),
    gradeAPriceUsd: gAKg > 0 && gARev > 0 ? Number((gARev / gAKg).toFixed(2)) : 5.5,
    gradeBKg: Number(gBKg.toFixed(1)),
    gradeBPriceUsd: gBKg > 0 && gBRev > 0 ? Number((gBRev / gBKg).toFixed(2)) : 4.0,
    gradeCKg: Number(gCKg.toFixed(1)),
    gradeCPriceUsd: gCKg > 0 && gCRev > 0 ? Number((gCRev / gCKg).toFixed(2)) : 1.8,
    capSeedsUsd: Number(caps.seeds.toFixed(2)),
    capFertUsd: Number(caps.fertilizers.toFixed(2)),
    capPestUsd: Number(caps.pesticides.toFixed(2)),
    capLaborUsd: Number(caps.labor.toFixed(2)),
    capUtilUsd: Number(caps.utilities.toFixed(2)),
    capToolsUsd: Number(caps.tools.toFixed(2)),
  };
}

export const HarvestSalesCapitalCalculator: React.FC<
  HarvestSalesCapitalCalculatorProps
> = ({ farm, batches, harvestLogs, expenses, onSavedToLedger }) => {
  const {
    language,
    currency,
    t,
    formatMoney,
    activeOperator,
    dispatchMutation,
    pushToast,
  } = useFarmSync();

  const initialSource = batches[0]?.id ?? 'farm';
  const [sourceId, setSourceId] = useState<string>(initialSource);
  const [targetBatchId, setTargetBatchId] = useState<string>(batches[0]?.id ?? '');
  const [sim, setSim] = useState<CapitalSimulatorValues>(() =>
    deriveValuesFromSource(initialSource, batches, harvestLogs, expenses)
  );

  const currencySymbol = currency === 'IDR' ? 'Rp' : '$';

  const handleSourceChange = (nextSource: string) => {
    setSourceId(nextSource);
    if (nextSource !== 'custom' && nextSource !== 'farm') {
      setTargetBatchId(nextSource);
    }
    if (nextSource !== 'custom') {
      setSim(deriveValuesFromSource(nextSource, batches, harvestLogs, expenses));
    }
  };

  const summary = useMemo(() => {
    const totalHarvestKg = sim.gradeAKg + sim.gradeBKg + sim.gradeCKg;
    const grossSalesUsd =
      sim.gradeAKg * sim.gradeAPriceUsd +
      sim.gradeBKg * sim.gradeBPriceUsd +
      sim.gradeCKg * sim.gradeCPriceUsd;
    const totalCapitalUsd =
      sim.capSeedsUsd +
      sim.capFertUsd +
      sim.capPestUsd +
      sim.capLaborUsd +
      sim.capUtilUsd +
      sim.capToolsUsd;
    const netProfitUsd = grossSalesUsd - totalCapitalUsd;
    const roiPercent =
      totalCapitalUsd > 0 ? (netProfitUsd / totalCapitalUsd) * 100 : 0;
    const hppPerKgUsd =
      totalHarvestKg > 0 ? totalCapitalUsd / totalHarvestKg : 0;
    const avgPricePerKgUsd =
      totalHarvestKg > 0 ? grossSalesUsd / totalHarvestKg : 0;
    const netMarginPerKgUsd = avgPricePerKgUsd - hppPerKgUsd;
    const bepYieldKg =
      avgPricePerKgUsd > 0 ? totalCapitalUsd / avgPricePerKgUsd : 0;

    return {
      totalHarvestKg,
      grossSalesUsd,
      totalCapitalUsd,
      netProfitUsd,
      roiPercent,
      hppPerKgUsd,
      avgPricePerKgUsd,
      netMarginPerKgUsd,
      bepYieldKg,
    };
  }, [sim]);

  const handleSaveToLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedId =
      sourceId !== 'farm' && sourceId !== 'custom' ? sourceId : targetBatchId;
    const targetBatch = batches.find((b) => b.id === resolvedId) ?? batches[0];
    const today = todayIsoDate();
    const nowIso = new Date().toISOString();

    if (targetBatch) {
      const grades: Array<{
        kg: number;
        priceUsd: number;
        grade: 'Grade A' | 'Grade B' | 'Grade C';
      }> = [
        { kg: sim.gradeAKg, priceUsd: sim.gradeAPriceUsd, grade: 'Grade A' },
        { kg: sim.gradeBKg, priceUsd: sim.gradeBPriceUsd, grade: 'Grade B' },
        { kg: sim.gradeCKg, priceUsd: sim.gradeCPriceUsd, grade: 'Grade C' },
      ];

      for (const g of grades) {
        if (g.kg > 0) {
          await dispatchMutation(
            {
              type: 'LOG_HARVEST',
              log: {
                id: `hlog-sim-${Date.now()}-${g.grade.replace(/\s+/g, '')}`,
                farmId: farm.id,
                plotId: targetBatch.plotId,
                batchId: targetBatch.id,
                cropName: targetBatch.cropName,
                variety: targetBatch.variety,
                harvestDate: today,
                weightKg: g.kg,
                qualityGrade: g.grade,
                saleValueUsd: Number((g.kg * g.priceUsd).toFixed(2)),
                buyerName: 'Market Sale',
                operatorId: activeOperator.id,
                operatorName: activeOperator.name,
                photoDataUrl: null,
                notes:
                  language === 'id'
                    ? 'Dicatat dari Kalkulator Panen & Modal'
                    : 'Saved from Harvest & Capital Calculator',
                createdAt: nowIso,
              },
            },
            farm.id
          );
        }
      }
    }

    const capItems: Array<{ cat: ExpenseCategory; usd: number; label: string }> = [
      { cat: 'seeds', usd: sim.capSeedsUsd, label: t('cat_seeds') },
      { cat: 'fertilizers', usd: sim.capFertUsd, label: t('cat_fertilizers') },
      { cat: 'pesticides', usd: sim.capPestUsd, label: t('cat_pesticides') },
      { cat: 'labor', usd: sim.capLaborUsd, label: t('cat_labor') },
      { cat: 'utilities', usd: sim.capUtilUsd, label: t('cat_utilities') },
      { cat: 'tools', usd: sim.capToolsUsd, label: t('cat_tools') },
    ];

    for (const item of capItems) {
      if (item.usd > 0) {
        await dispatchMutation(
          {
            type: 'LOG_EXPENSE',
            expense: {
              id: `exp-sim-${Date.now()}-${item.cat}`,
              farmId: farm.id,
              batchId: targetBatch ? targetBatch.id : null,
              category: item.cat,
              title: item.label,
              amountUsd: Number(item.usd.toFixed(2)),
              incurredDate: today,
              vendor: '',
              operatorId: activeOperator.id,
              operatorName: activeOperator.name,
              photoDataUrl: null,
              notes: '',
              createdAt: nowIso,
            },
          },
          farm.id
        );
      }
    }

    pushToast(
      language === 'id'
        ? 'Hasil panen, penjualan & modal proses disimpan ke buku kas!'
        : 'Harvest yield, sales & process capital saved to ledger!',
      'seafoam'
    );
    onSavedToLedger?.();
  };

  return (
    <section
      className="parchment-card"
      style={{ padding: 18, marginBottom: 20 }}
      aria-label={t('simTitle')}
    >
      <div className="modal-header" style={{ marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={22} weight="bold" aria-hidden="true" />
            <h2
              className="panel-heading"
              style={{ color: 'var(--ink-dark)', fontSize: '1.1rem' }}
            >
              {t('simTitle')}
            </h2>
          </div>
          <p
            style={{
              margin: '4px 0 0',
              fontSize: '0.82rem',
              color: 'var(--ink-secondary)',
            }}
          >
            {t('simSubtitle')}
          </p>
        </div>
      </div>

      {/* Live Output Hero Card */}
      <div
        className="ocean-panel-card"
        style={{ padding: 16, marginBottom: 16 }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            color: 'var(--accent-seafoam)',
            textTransform: 'uppercase',
            marginBottom: 10,
          }}
        >
          {t('secSummary')} ({currency})
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div
            style={{
              padding: 11,
              borderRadius: 10,
              background: 'rgba(11, 29, 44, 0.72)',
              border: '1px solid var(--border-slate)',
            }}
          >
            <div style={{ fontSize: '0.73rem', color: 'var(--text-on-ocean-muted)' }}>
              {t('grossSalesRevenue')}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.22rem',
                fontWeight: 700,
                color: 'var(--accent-seafoam)',
              }}
            >
              {formatMoney(summary.grossSalesUsd)}
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
              {t('totalHarvestYield')}: {summary.totalHarvestKg.toFixed(1)} kg
            </div>
          </div>

          <div
            style={{
              padding: 11,
              borderRadius: 10,
              background: 'rgba(11, 29, 44, 0.72)',
              border: '1px solid var(--border-slate)',
            }}
          >
            <div style={{ fontSize: '0.73rem', color: 'var(--text-on-ocean-muted)' }}>
              {t('totalCapitalSpent')}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.22rem',
                fontWeight: 700,
                color: 'var(--accent-coral)',
              }}
            >
              {formatMoney(summary.totalCapitalUsd)}
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
              {t('hppPerKg')}: {formatMoney(summary.hppPerKgUsd)}/kg
            </div>
          </div>

          <div
            style={{
              padding: 11,
              borderRadius: 10,
              background:
                summary.netProfitUsd >= 0
                  ? 'rgba(46, 196, 182, 0.16)'
                  : 'rgba(255, 107, 87, 0.18)',
              border: `1.5px solid ${
                summary.netProfitUsd >= 0
                  ? 'var(--accent-seafoam)'
                  : 'var(--accent-coral)'
              }`,
            }}
          >
            <div style={{ fontSize: '0.73rem', color: 'var(--text-on-ocean)' }}>
              {t('netProfitLoss')}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.28rem',
                fontWeight: 700,
                color:
                  summary.netProfitUsd >= 0
                    ? 'var(--accent-seafoam)'
                    : 'var(--accent-coral)',
              }}
            >
              {summary.netProfitUsd >= 0 ? '+' : ''}
              {formatMoney(summary.netProfitUsd)}
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
              ROI: {summary.roiPercent >= 0 ? '+' : ''}
              {summary.roiPercent.toFixed(1)}%
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            fontSize: '0.75rem',
            fontFamily: 'var(--font-mono)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.05)',
            }}
          >
            <div style={{ color: 'var(--text-on-ocean-muted)' }}>
              {t('avgPricePerKg')}
            </div>
            <strong>{formatMoney(summary.avgPricePerKgUsd)}</strong>
          </div>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.05)',
            }}
          >
            <div style={{ color: 'var(--text-on-ocean-muted)' }}>
              {t('netMarginPerKg')}
            </div>
            <strong
              style={{
                color:
                  summary.netMarginPerKgUsd >= 0
                    ? 'var(--accent-seafoam)'
                    : 'var(--accent-coral)',
              }}
            >
              {summary.netMarginPerKgUsd >= 0 ? '+' : ''}
              {formatMoney(summary.netMarginPerKgUsd)}
            </strong>
          </div>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.05)',
            }}
          >
            <div style={{ color: 'var(--text-on-ocean-muted)' }}>
              {t('bepYieldKg')}
            </div>
            <strong style={{ color: 'var(--accent-amber)' }}>
              {summary.bepYieldKg.toFixed(1)} kg
            </strong>
          </div>
        </div>
      </div>

      {/* Interactive Inputs */}
      <form onSubmit={(e) => void handleSaveToLedger(e)}>
        <div className="form-field" style={{ marginBottom: 14 }}>
          <label className="form-label" htmlFor="sim-source-picker">
            {t('loadSourceLabel')}
          </label>
          <select
            id="sim-source-picker"
            className="form-select"
            value={sourceId}
            onChange={(e) => handleSourceChange(e.target.value)}
          >
            <option value="farm">
              {t('wholeFarmOption')} — {farm.name}
            </option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.batchCode} · {b.cropName} ({b.variety})
              </option>
            ))}
            <option value="custom">{t('customOption')}</option>
          </select>
        </div>

        <strong
          style={{
            display: 'block',
            marginBottom: 8,
            color: 'var(--badge-seafoam-ink)',
            fontSize: '0.9rem',
          }}
        >
          {t('secYieldSales')} ({currencySymbol})
        </strong>
        <div className="form-grid" style={{ marginBottom: 16 }}>
          <div className="form-field">
            <label className="form-label">{t('gradeALabel')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              className="form-input"
              value={sim.gradeAKg}
              onChange={(e) =>
                setSim((p) => ({ ...p, gradeAKg: Number(e.target.value) || 0 }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">
              {t('pricePerKg')} A ({currencySymbol})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.gradeAPriceUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  gradeAPriceUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t('gradeBLabel')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              className="form-input"
              value={sim.gradeBKg}
              onChange={(e) =>
                setSim((p) => ({ ...p, gradeBKg: Number(e.target.value) || 0 }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">
              {t('pricePerKg')} B ({currencySymbol})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.gradeBPriceUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  gradeBPriceUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t('gradeCLabel')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              className="form-input"
              value={sim.gradeCKg}
              onChange={(e) =>
                setSim((p) => ({ ...p, gradeCKg: Number(e.target.value) || 0 }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">
              {t('pricePerKg')} C ({currencySymbol})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.gradeCPriceUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  gradeCPriceUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
        </div>

        <strong
          style={{
            display: 'block',
            marginBottom: 8,
            color: 'var(--badge-coral-ink)',
            fontSize: '0.9rem',
          }}
        >
          {t('secProcessCapital')} ({currencySymbol})
        </strong>
        <div className="form-grid" style={{ marginBottom: 16 }}>
          <div className="form-field">
            <label className="form-label">{t('cat_seeds')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capSeedsUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capSeedsUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">{t('cat_fertilizers')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capFertUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capFertUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">{t('cat_pesticides')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capPestUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capPestUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">{t('cat_labor')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capLaborUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capLaborUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">{t('cat_utilities')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capUtilUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capUtilUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label">{t('cat_tools')}</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="form-input"
              value={usdToDisplayUnit(sim.capToolsUsd, currency)}
              onChange={(e) =>
                setSim((p) => ({
                  ...p,
                  capToolsUsd: displayUnitToUsd(
                    Number(e.target.value) || 0,
                    currency
                  ),
                }))
              }
            />
          </div>
        </div>

        <button
          type="submit"
          className="btn-tactile seafoam"
          style={{ width: '100%', minHeight: 50 }}
        >
          <FloppyDisk size={19} weight="bold" aria-hidden="true" />
          <span>{t('saveSimToLedger')}</span>
        </button>
      </form>
    </section>
  );
};
