import React from 'react';
import {
  Basket,
  Coins,
  Plant,
  Scales,
  TrendUp,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { FarmKpiSummary } from '../utils/cropCalculator';

interface FarmKpiStripProps {
  kpis: FarmKpiSummary;
  onJumpToProfit?: () => void;
}

export const FarmKpiStrip: React.FC<FarmKpiStripProps> = ({
  kpis,
  onJumpToProfit,
}) => {
  const { t, formatMoney, roleMode } = useFarmSync();
  const profitPositive = kpis.netProfitUsd >= 0;
  const isWorker = roleMode === 'worker';

  return (
    <section className="kpi-grid" aria-label="Farm Key Performance Indicators">
      <article className="parchment-card kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">{t('kpiActivePlots')}</span>
          <span className="kpi-icon-stamp seafoam" aria-hidden="true">
            <Plant size={18} weight="bold" />
          </span>
        </div>
        <div className="kpi-value">
          {kpis.activePlots}
          <span style={{ fontSize: '0.95rem', color: 'var(--ink-secondary)' }}>
            /{kpis.totalPlots}
          </span>
        </div>
        <div className="kpi-submeta">
          <span>
            {kpis.utilizationPercent}% {t('kpiCapacityPlanted')}
          </span>
          {kpis.attentionPlotsCount > 0 ? (
            <span className="status-badge coral">{kpis.attentionPlotsCount}!</span>
          ) : (
            <span className="status-badge seafoam">OK</span>
          )}
        </div>
      </article>

      {!isWorker && (
        <article
          className="parchment-card kpi-card"
          style={{ cursor: onJumpToProfit ? 'pointer' : 'default' }}
          onClick={onJumpToProfit}
        >
          <div className="kpi-card-top">
            <span className="kpi-label">{t('kpiNetAndCost')}</span>
            <span
              className={`kpi-icon-stamp ${profitPositive ? 'seafoam' : 'coral'}`}
              aria-hidden="true"
            >
              <TrendUp size={18} weight="bold" />
            </span>
          </div>
          <div
            className="kpi-value"
            style={{ color: profitPositive ? 'var(--ink-dark)' : '#9E1F10' }}
          >
            {profitPositive ? '+' : ''}
            {formatMoney(kpis.netProfitUsd, true)}
          </div>
          <div className="kpi-submeta">
            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
              HPP:{' '}
              {kpis.costPerKgUsd !== null
                ? `${formatMoney(kpis.costPerKgUsd, true)}/kg`
                : '—'}
            </span>
          </div>
        </article>
      )}

      <article
        className="parchment-card kpi-card"
        style={{ cursor: !isWorker && onJumpToProfit ? 'pointer' : 'default' }}
        onClick={!isWorker ? onJumpToProfit : undefined}
      >
        <div className="kpi-card-top">
          <span className="kpi-label">{t('kpiTotalYield')}</span>
          <span className="kpi-icon-stamp seafoam" aria-hidden="true">
            <Scales size={18} weight="bold" />
          </span>
        </div>
        <div className="kpi-value">
          {kpis.totalYieldKg.toFixed(1)}{' '}
          <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>kg</span>
        </div>
        <div className="kpi-submeta">
          <span>
            {kpis.gradeAPercent}% {t('kpiGradeAShare')}
          </span>
          {!isWorker && (
            <span className="status-badge seafoam">
              {formatMoney(kpis.totalRevenueUsd, true)}
            </span>
          )}
        </div>
      </article>

      {!isWorker && (
        <article
          className="parchment-card kpi-card"
          style={{ cursor: onJumpToProfit ? 'pointer' : 'default' }}
          onClick={onJumpToProfit}
        >
          <div className="kpi-card-top">
            <span className="kpi-label">{t('kpiTotalExpenses')}</span>
            <span className="kpi-icon-stamp coral" aria-hidden="true">
              <Coins size={18} weight="bold" />
            </span>
          </div>
          <div className="kpi-value">
            {formatMoney(kpis.totalExpensesUsd, true)}
          </div>
          <div className="kpi-submeta">
            <span>{t('kpiExpensesSub')}</span>
          </div>
        </article>
      )}

      <article className="parchment-card kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">{t('kpiUpcomingHarvests')}</span>
          <span className="kpi-icon-stamp amber" aria-hidden="true">
            <Basket size={18} weight="bold" />
          </span>
        </div>
        <div className="kpi-value">{kpis.upcomingHarvestsCount}</div>
        <div className="kpi-submeta">
          <span>
            {kpis.readyNowCount} {t('kpiReadyNow')}
          </span>
          {kpis.fertilizerAlertsCount > 0 && (
            <span className="status-badge amber">
              {kpis.fertilizerAlertsCount} {t('kpiFeedDue')}
            </span>
          )}
        </div>
      </article>
    </section>
  );
};
