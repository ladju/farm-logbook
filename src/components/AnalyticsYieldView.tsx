import React, { useMemo, useState } from 'react';
import {
  Basket,
  ChatCircleText,
  Check,
  Coins,
  Copy,
  DownloadSimple,
  ImageSquare,
  MagnifyingGlass,
  PencilSimple,
  Trash,
  Wallet,
  X,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import { displayUnitToUsd, usdToDisplayUnit } from '../i18n/translations';
import type {
  CropBatch,
  ExpenseCategory,
  ExpenseEntry,
  Farm,
  HarvestLog,
} from '../types/farm';
import type { DateFilterRange, FarmKpiSummary } from '../utils/cropCalculator';
import {
  buildWhatsAppRecapText,
  computeBuyerReceivables,
  computeFarmAnalytics,
  diffDaysIso,
  exportLedgerCsv,
  formatShortDate,
  HARVEST_UNIT_DEFAULTS,
  isDateInRange,
  todayIsoDate,
} from '../utils/cropCalculator';
import { HarvestSalesCapitalCalculator } from './HarvestSalesCapitalCalculator';

interface AnalyticsYieldViewProps {
  farm: Farm;
  batches: CropBatch[];
  kpis: FarmKpiSummary;
  harvestLogs: HarvestLog[];
  expenses: ExpenseEntry[];
  onOpenQuickHarvest: () => void;
  onOpenQuickExpense: () => void;
  onEditHarvest: (log: HarvestLog) => void;
  onEditExpense: (expense: ExpenseEntry) => void;
}

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  seeds: '#2EC4B6',
  fertilizers: '#F4A236',
  pesticides: '#FF6B57',
  tools: '#4EA8DE',
  labor: '#A389F4',
  utilities: '#68D391',
};

export const AnalyticsYieldView: React.FC<AnalyticsYieldViewProps> = ({
  farm,
  batches,
  kpis,
  harvestLogs,
  expenses,
  onOpenQuickHarvest,
  onOpenQuickExpense,
  onEditHarvest,
  onEditExpense,
}) => {
  const {
    snapshot,
    language,
    currency,
    t,
    formatMoney,
    dispatchMutation,
    pushToast,
    pendingLogIds,
  } = useFarmSync();
  const isId = language === 'id';
  const today = todayIsoDate();

  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'harvests' | 'expenses'>(
    'all'
  );
  const [dateRange, setDateRange] = useState<DateFilterRange>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [partialInputs, setPartialInputs] = useState<Record<string, string>>({});
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);

  const isFiltering =
    dateRange !== 'all' || searchQuery.trim().length > 0;

  const filteredHarvests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return harvestLogs.filter((h) => {
      if (!isDateInRange(h.harvestDate, dateRange, customFrom, customTo, today)) {
        return false;
      }
      if (!q) return true;
      return (
        h.cropName.toLowerCase().includes(q) ||
        h.variety.toLowerCase().includes(q) ||
        (h.buyerName || '').toLowerCase().includes(q) ||
        (h.notes || '').toLowerCase().includes(q) ||
        (h.operatorName || '').toLowerCase().includes(q)
      );
    });
  }, [harvestLogs, dateRange, customFrom, customTo, today, searchQuery]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (!isDateInRange(e.incurredDate, dateRange, customFrom, customTo, today)) {
        return false;
      }
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.vendor || '').toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q) ||
        (e.operatorName || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, dateRange, customFrom, customTo, today, searchQuery]);

  const activeKpis = useMemo(() => {
    if (!isFiltering) return kpis;
    return computeFarmAnalytics(
      snapshot,
      farm.id,
      today,
      filteredHarvests,
      filteredExpenses
    );
  }, [isFiltering, kpis, snapshot, farm.id, today, filteredHarvests, filteredExpenses]);

  const buyerReceivables = useMemo(
    () => computeBuyerReceivables(filteredHarvests, today),
    [filteredHarvests, today]
  );

  const waRecapText = useMemo(
    () => buildWhatsAppRecapText(farm, batches, activeKpis, formatMoney, language),
    [farm, batches, activeKpis, formatMoney, language]
  );

  const categoryEntries = useMemo(() => {
    const keys: ExpenseCategory[] = [
      'seeds',
      'fertilizers',
      'pesticides',
      'labor',
      'utilities',
      'tools',
    ];
    return keys
      .map((cat) => ({
        category: cat,
        label: t(`cat_${cat}`),
        amount: activeKpis.expensesByCategory[cat] ?? 0,
        color: CATEGORY_COLORS[cat],
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [activeKpis.expensesByCategory, t]);

  const maxCategoryAmount = Math.max(
    1,
    ...categoryEntries.map((e) => e.amount)
  );

  const gradeTotals = useMemo(() => {
    const map = { 'Grade A': 0, 'Grade B': 0, 'Grade C': 0 };
    for (const h of filteredHarvests) {
      map[h.qualityGrade] = (map[h.qualityGrade] ?? 0) + h.weightKg;
    }
    return map;
  }, [filteredHarvests]);

  const handleDownloadCsv = () => {
    const csv = exportLedgerCsv(filteredHarvests, filteredExpenses, farm.name);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${farm.code.toLowerCase()}-yield-capital-ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteHarvest = async (h: HarvestLog) => {
    await dispatchMutation({ type: 'DELETE_HARVEST', logId: h.id }, farm.id);
    pushToast(
      isId
        ? `Dihapus: Panen ${h.cropName} (${h.weightKg.toFixed(1)} kg)`
        : `Deleted: ${h.cropName} harvest (${h.weightKg.toFixed(1)} kg)`,
      'amber',
      () => {
        void dispatchMutation(
          { type: 'LOG_HARVEST', log: h, markBatchHarvested: false },
          farm.id
        );
      },
      `↩ ${t('undoBtn')}`
    );
  };

  const handleDeleteExpense = async (e: ExpenseEntry) => {
    await dispatchMutation({ type: 'DELETE_EXPENSE', expenseId: e.id }, farm.id);
    pushToast(
      isId
        ? `Dihapus: ${e.title} (${formatMoney(e.amountUsd)})`
        : `Deleted: ${e.title} (${formatMoney(e.amountUsd)})`,
      'amber',
      () => {
        void dispatchMutation({ type: 'LOG_EXPENSE', expense: e }, farm.id);
      },
      `↩ ${t('undoBtn')}`
    );
  };

  const handleMarkPaid = async (h: HarvestLog) => {
    await dispatchMutation({ type: 'MARK_HARVEST_PAID', logId: h.id }, farm.id);
    pushToast(
      isId
        ? `✓ Piutang ${h.cropName} ditandai Lunas`
        : `✓ Marked ${h.cropName} credit sale as Paid`,
      'seafoam'
    );
  };

  const handleRecordPartialPayment = async (h: HarvestLog) => {
    const rawStr = partialInputs[h.id];
    const paidSoFar = Math.min(h.saleValueUsd, Math.max(0, Number(h.amountPaidUsd ?? 0)));
    const remainingUsd = Math.max(0, h.saleValueUsd - paidSoFar);
    const defaultDisp = usdToDisplayUnit(
      Number((remainingUsd / 2).toFixed(2)),
      currency
    );
    const parsedDisp =
      rawStr !== undefined && rawStr.trim() !== ''
        ? Number(rawStr)
        : defaultDisp;
    const payUsd = displayUnitToUsd(Math.max(0, parsedDisp || 0), currency);
    if (payUsd <= 0) return;

    await dispatchMutation(
      {
        type: 'RECORD_HARVEST_PAYMENT',
        logId: h.id,
        paymentUsd: Number(payUsd.toFixed(2)),
      },
      farm.id
    );
    setPartialInputs((prev) => ({ ...prev, [h.id]: '' }));
    pushToast(
      isId
        ? `✓ Pembayaran ${formatMoney(payUsd)} dicatat untuk ${h.buyerName || h.cropName}`
        : `✓ Recorded ${formatMoney(payUsd)} payment for ${h.buyerName || h.cropName}`,
      'seafoam'
    );
  };

  const copyWaRecap = async () => {
    try {
      await navigator.clipboard.writeText(waRecapText);
      pushToast(
        isId ? '✓ Rekap WA disalin ke clipboard' : '✓ WA recap copied to clipboard',
        'seafoam'
      );
    } catch {
      pushToast(
        isId ? 'Teks siap disalin manual di kotak' : 'Select text in box to copy',
        'amber'
      );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Interactive Harvest Yield, Sales & Process Capital Calculator */}
      <HarvestSalesCapitalCalculator
        farm={farm}
        batches={batches}
        harvestLogs={filteredHarvests}
        expenses={filteredExpenses}
      />

      {/* Top Action Header */}
      <div className="section-toolbar" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="panel-heading">
            {isId
              ? `Rekap Realisasi Panen, Penjualan & Modal · ${farm.name}`
              : `Realized Yield, Sales & Capital Ledger · ${farm.name}`}
          </h2>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-analytics-log-harvest"
            type="button"
            className="btn-tactile seafoam"
            onClick={onOpenQuickHarvest}
          >
            <Basket size={18} weight="bold" aria-hidden="true" />
            <span>{t('qlHarvest')}</span>
          </button>
          <button
            id="btn-analytics-log-expense"
            type="button"
            className="btn-tactile coral"
            onClick={onOpenQuickExpense}
          >
            <Coins size={18} weight="bold" aria-hidden="true" />
            <span>{t('qlExpense')}</span>
          </button>
          <button
            id="btn-open-wa-recap"
            type="button"
            className="btn-tactile amber"
            onClick={() => setWaModalOpen(true)}
          >
            <ChatCircleText size={18} weight="bold" aria-hidden="true" />
            <span>{t('waRecapBtn')}</span>
          </button>
          <button
            id="btn-export-ledger-csv"
            type="button"
            className="btn-tactile parchment"
            onClick={handleDownloadCsv}
          >
            <DownloadSimple size={18} weight="bold" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Date-Range / Season Filter & Search Toolbar */}
      <div
        id="analytics-filter-bar"
        className="parchment-card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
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
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { key: 'all', label: t('filterAll') },
                { key: '7d', label: t('filter7d') },
                { key: '30d', label: t('filter30d') },
                { key: 'month', label: t('filterMonth') },
                { key: 'custom', label: t('filterCustom') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                id={`date-filter-${opt.key}`}
                type="button"
                className="btn-compact"
                style={{
                  background:
                    dateRange === opt.key
                      ? 'var(--ink-dark)'
                      : 'var(--bg-parchment-highlight)',
                  color:
                    dateRange === opt.key
                      ? 'var(--bg-parchment)'
                      : 'var(--ink-dark)',
                }}
                onClick={() => setDateRange(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: '#FFF',
              border: '1.5px solid var(--border-parchment-strong)',
              borderRadius: 8,
              padding: '4px 10px',
              minHeight: 38,
              flex: '1 1 200px',
              maxWidth: 320,
            }}
          >
            <MagnifyingGlass size={15} color="var(--ink-secondary)" aria-hidden="true" />
            <input
              id="analytics-search"
              aria-label={t('searchLedgerPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchLedgerPlaceholder')}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--ink-dark)',
                width: '100%',
                fontSize: '0.84rem',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--ink-secondary)',
                  padding: 2,
                }}
              >
                <X size={13} weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {dateRange === 'custom' && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>
              {isId ? 'Dari:' : 'From:'}{' '}
              <input
                id="date-filter-from"
                type="date"
                className="form-input"
                style={{ display: 'inline-block', width: 'auto', minHeight: 34, padding: '4px 8px' }}
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
            </label>
            <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>
              {isId ? 'Sampai:' : 'To:'}{' '}
              <input
                id="date-filter-to"
                type="date"
                className="form-input"
                style={{ display: 'inline-block', width: 'auto', minHeight: 34, padding: '4px 8px' }}
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </label>
          </div>
        )}
      </div>

      {/* Paid / Credit / Unsold Stock / Loss Summary Strip */}
      <div
        className="parchment-card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.82rem',
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="status-badge seafoam">
            {t('statusPaid')}: {formatMoney(activeKpis.paidRevenueUsd)}
          </span>
          <span className="status-badge amber">
            {t('statusCredit')}: {formatMoney(activeKpis.creditRevenueUsd)}
          </span>
          <span className="status-badge subtle">
            {t('statusStock')}: {activeKpis.unsoldStockKg.toFixed(1)} kg
          </span>
          {activeKpis.lossKg > 0 && (
            <span className="status-badge coral">
              {t('statusLoss')}: {activeKpis.lossKg.toFixed(1)} kg
            </span>
          )}
        </div>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
          {filteredHarvests.length} {isId ? 'panen' : 'harvests'} · {filteredExpenses.length}{' '}
          {isId ? 'modal' : 'expenses'}
        </span>
      </div>

      {/* Buyer Receivables Tracker (Buku Piutang) */}
      <section
        id="buyer-receivables-section"
        className="parchment-card"
        style={{ padding: 18 }}
        aria-label={t('receivablesTitle')}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wallet size={20} weight="bold" aria-hidden="true" />
            <h3
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '1.04rem',
              }}
            >
              {t('receivablesTitle')}
            </h3>
          </div>
          <span className={`status-badge ${buyerReceivables.length > 0 ? 'amber' : 'seafoam'}`}>
            {buyerReceivables.length > 0
              ? `${t('remainingBalance')}: ${formatMoney(
                  buyerReceivables.reduce((s, g) => s + g.remainingUsd, 0)
                )}`
              : t('receivablesEmpty')}
          </span>
        </div>

        {buyerReceivables.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
            ✓ {t('receivablesEmpty')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {buyerReceivables.map((group) => (
              <div
                key={group.buyerName}
                className="receivable-buyer-card"
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--bg-parchment-highlight)',
                  border:
                    group.overdueCount > 0
                      ? '1.5px solid var(--accent-coral)'
                      : '1px solid var(--border-parchment-strong)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{group.buyerName}</strong>
                      {group.overdueCount > 0 && (
                        <span className="status-badge coral">
                          ⚠️ {t('overdueBadge')} ({group.overdueCount})
                        </span>
                      )}
                      {group.earliestDueDate && (
                        <span className="status-badge subtle">
                          {t('dueDateLabel')}: {formatShortDate(group.earliestDueDate, language)}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        color: 'var(--ink-secondary)',
                        marginTop: 2,
                      }}
                    >
                      {t('paidSoFar')}: {formatMoney(group.totalPaidUsd)} /{' '}
                      {formatMoney(group.totalBilledUsd)}
                    </div>
                  </div>
                  <span className="status-badge amber">
                    {t('remainingBalance')}: {formatMoney(group.remainingUsd)}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {group.logs.map((log) => {
                    const paid = Math.min(
                      log.saleValueUsd,
                      Math.max(0, Number(log.amountPaidUsd ?? 0))
                    );
                    const remUsd = Math.max(0, Number((log.saleValueUsd - paid).toFixed(2)));
                    const isOverdue = Boolean(
                      log.creditDueDate && diffDaysIso(today, log.creditDueDate) < 0
                    );
                    const placeholderAmt = usdToDisplayUnit(
                      Number((remUsd / 2).toFixed(2)),
                      currency
                    );

                    return (
                      <div
                        key={log.id}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'var(--bg-parchment)',
                          border: '1px solid var(--border-parchment)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <div style={{ fontSize: '0.8rem' }}>
                          <strong>
                            {log.cropName} ({log.weightKg.toFixed(1)} kg)
                          </strong>{' '}
                          · {formatShortDate(log.harvestDate, language)}
                          {log.creditDueDate && (
                            <span
                              style={{
                                marginLeft: 6,
                                color: isOverdue
                                  ? 'var(--badge-coral-ink)'
                                  : 'var(--ink-secondary)',
                                fontWeight: isOverdue ? 700 : 500,
                              }}
                            >
                              · {t('dueDateLabel')}:{' '}
                              {formatShortDate(log.creditDueDate, language)}
                            </span>
                          )}
                          <div
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.73rem',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            {t('paidSoFar')}: {formatMoney(paid)} · {t('remainingBalance')}:{' '}
                            <strong>{formatMoney(remUsd)}</strong>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            aria-label={`${t('recordPaymentBtn')} ${log.cropName}`}
                            className="form-input input-partial-payment"
                            style={{ width: 112, minHeight: 34, padding: '4px 8px' }}
                            placeholder={String(placeholderAmt)}
                            value={partialInputs[log.id] ?? ''}
                            onChange={(e) =>
                              setPartialInputs((prev) => ({
                                ...prev,
                                [log.id]: e.target.value,
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn-compact btn-record-payment"
                            onClick={() => void handleRecordPartialPayment(log)}
                          >
                            {t('recordPaymentBtn')}
                          </button>
                          <button
                            type="button"
                            className="btn-compact btn-receivable-paid"
                            style={{
                              background: 'var(--accent-seafoam)',
                              color: 'var(--ink-dark)',
                              borderColor: 'var(--ink-dark)',
                            }}
                            onClick={() => void handleMarkPaid(log)}
                          >
                            <Check size={13} weight="bold" aria-hidden="true" />
                            <span>{t('markPaidBtn')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Charts Row */}
      <div className="analytics-grid-2col">
        {/* Process Capital Breakdown SVG Bar Chart */}
        <section
          className="parchment-card"
          style={{ padding: 18 }}
          aria-label={t('secProcessCapital')}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              marginBottom: 12,
            }}
          >
            <h3
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '1.02rem',
              }}
            >
              {t('secProcessCapital')}
            </h3>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                fontSize: '0.88rem',
              }}
            >
              {formatMoney(activeKpis.totalExpensesUsd)}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {categoryEntries.map((item) => {
              const pct =
                activeKpis.totalExpensesUsd > 0
                  ? Math.round((item.amount / activeKpis.totalExpensesUsd) * 100)
                  : 0;
              const widthPct = Math.max(
                item.amount > 0 ? 4 : 0,
                Math.round((item.amount / maxCategoryAmount) * 100)
              );
              return (
                <div key={item.category}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      marginBottom: 3,
                    }}
                  >
                    <span>{item.label}</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatMoney(item.amount)} ({pct}%)
                    </span>
                  </div>
                  <svg
                    width="100%"
                    height="11"
                    role="img"
                    aria-label={`${item.label}: ${formatMoney(item.amount)}`}
                  >
                    <rect
                      x="0"
                      y="0"
                      width="100%"
                      height="11"
                      rx="5.5"
                      fill="rgba(16, 34, 48, 0.12)"
                    />
                    <rect
                      x="0"
                      y="0"
                      width={`${widthPct}%`}
                      height="11"
                      rx="5.5"
                      fill={item.color}
                      stroke="#102230"
                      strokeWidth="1"
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </section>

        {/* Harvest Quality & Unit Economics Summary */}
        <section
          className="parchment-card"
          style={{
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div>
            <h3
              style={{
                margin: '0 0 10px',
                fontFamily: 'var(--font-display)',
                fontSize: '1.02rem',
              }}
            >
              {t('totalHarvestYield')} ({activeKpis.totalYieldKg.toFixed(1)} kg)
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {(
                [
                  { grade: 'Grade A', color: '#2EC4B6' },
                  { grade: 'Grade B', color: '#F4A236' },
                  { grade: 'Grade C', color: '#FF6B57' },
                ] as const
              ).map(({ grade, color }) => {
                const kg = gradeTotals[grade];
                const pct =
                  activeKpis.totalYieldKg > 0
                    ? Math.round((kg / activeKpis.totalYieldKg) * 100)
                    : 0;
                return (
                  <div
                    key={grade}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 8,
                      background: 'var(--bg-parchment-highlight)',
                      border: '1px solid var(--border-parchment)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        marginBottom: 4,
                      }}
                    >
                      <span>{grade}</span>
                      <span style={{ fontFamily: 'var(--font-mono)' }}>
                        {kg.toFixed(1)} kg ({pct}%)
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${pct}%`, background: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--ink-dark)',
              color: 'var(--bg-parchment)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  color: '#84A5BC',
                }}
              >
                {t('hppPerKg')}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  color: 'var(--accent-seafoam)',
                }}
              >
                {activeKpis.costPerKgUsd !== null
                  ? `${formatMoney(activeKpis.costPerKgUsd)} / kg`
                  : '—'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  color: '#84A5BC',
                }}
              >
                {t('avgPricePerKg')}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  color: 'var(--accent-amber)',
                }}
              >
                {activeKpis.avgSalePerKgUsd !== null
                  ? `${formatMoney(activeKpis.avgSalePerKgUsd)} / kg`
                  : '—'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Ranked Crop & Plot Profitability & Actual HPP/kg Leaderboard */}
      <section
        id="ranked-profit-leaderboard"
        className="parchment-card"
        style={{ padding: 18 }}
      >
        <h3
          style={{
            margin: '0 0 12px',
            fontFamily: 'var(--font-display)',
            fontSize: '1.04rem',
          }}
        >
          🏆 {t('rankedTitle')}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activeKpis.batchAnalytics.map((row, idx) => {
            const recoveryPct =
              row.totalAllocatedCostUsd > 0
                ? Math.min(
                    100,
                    Math.round((row.revenueUsd / row.totalAllocatedCostUsd) * 100)
                  )
                : 0;
            return (
              <div
                key={row.batchId}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--bg-parchment-highlight)',
                  border:
                    idx === 0 && row.netProfitUsd > 0
                      ? '1.5px solid var(--accent-seafoam)'
                      : '1px solid var(--border-parchment)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 6,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`status-badge ${idx === 0 ? 'seafoam' : 'ink'}`}>
                        #{idx + 1}
                      </span>
                      <strong>
                        {row.plotCode} · {row.cropName} ({row.variety})
                      </strong>
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.74rem',
                        color: 'var(--ink-secondary)',
                        marginTop: 3,
                      }}
                    >
                      {row.harvestedKg.toFixed(1)}/{row.targetYieldKg} kg ({row.targetPct}%) · HPP:{' '}
                      {row.costPerKgUsd !== null
                        ? `${formatMoney(row.costPerKgUsd)}/kg`
                        : '—'}{' '}
                      · {isId ? 'Jual' : 'Avg'}:{' '}
                      {row.revenuePerKgUsd !== null
                        ? `${formatMoney(row.revenuePerKgUsd)}/kg`
                        : '—'}
                    </div>
                  </div>
                  <span
                    className={`status-badge ${
                      row.netProfitUsd >= 0 ? 'seafoam' : 'coral'
                    }`}
                  >
                    {row.netProfitUsd >= 0 ? '+' : ''}
                    {formatMoney(row.netProfitUsd, true)}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.76rem',
                    color: 'var(--ink-secondary)',
                    marginBottom: 4,
                  }}
                >
                  <span>
                    {t('totalCapitalSpent')}:{' '}
                    <strong>{formatMoney(row.totalAllocatedCostUsd)}</strong>
                  </span>
                  <span>
                    {t('grossSalesRevenue')}:{' '}
                    <strong>{formatMoney(row.revenueUsd)}</strong> ({recoveryPct}%)
                  </span>
                </div>

                <div className="progress-track">
                  <div
                    className={`progress-fill ${
                      row.netProfitUsd >= 0 ? '' : 'amber'
                    }`}
                    style={{ width: `${recoveryPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Itemized Harvest & Capital Ledger */}
      <section id="itemized-ledger-section" className="parchment-card" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <h3
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: '1.04rem',
            }}
          >
            {isId
              ? 'Buku Kas Panen & Pengeluaran Modal'
              : 'Harvest & Process Capital Ledger'}
          </h3>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['all', 'harvests', 'expenses'] as const).map((tab) => (
              <button
                key={tab}
                id={`ledger-filter-${tab}`}
                type="button"
                className="btn-compact"
                style={{
                  background:
                    ledgerFilter === tab
                      ? 'var(--ink-dark)'
                      : 'var(--bg-parchment-highlight)',
                  color:
                    ledgerFilter === tab
                      ? 'var(--bg-parchment)'
                      : 'var(--ink-dark)',
                }}
                onClick={() => setLedgerFilter(tab)}
              >
                {tab === 'all'
                  ? isId
                    ? 'Semua'
                    : 'All'
                  : tab === 'harvests'
                    ? `${isId ? 'Panen' : 'Harvests'} (${filteredHarvests.length})`
                    : `${isId ? 'Modal' : 'Capital'} (${filteredExpenses.length})`}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ledgerFilter !== 'expenses' &&
            filteredHarvests.map((h) => {
              const status = h.saleStatus ?? 'paid';
              const isPendingSync = pendingLogIds.has(h.id);
              const unitType = h.unitType ?? 'kg';
              const unitMeta = HARVEST_UNIT_DEFAULTS[unitType];
              const unitNote =
                unitType !== 'kg' && h.unitQty
                  ? ` (${h.unitQty} ${isId ? unitMeta.labelId : unitMeta.labelEn})`
                  : '';
              const statusBadgeClass =
                status === 'paid'
                  ? 'seafoam'
                  : status === 'credit'
                    ? 'amber'
                    : status === 'loss'
                      ? 'coral'
                      : 'subtle';
              const statusLabel =
                status === 'paid'
                  ? t('statusPaid')
                  : status === 'credit'
                    ? t('statusCredit')
                    : status === 'loss'
                      ? t('statusLoss')
                      : t('statusStock');

              return (
                <div
                  key={h.id}
                  className="ledger-row-card"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-parchment-highlight)',
                    border: '1px solid var(--border-parchment)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="status-badge seafoam">
                        {isId ? 'Panen' : 'Harvest'}
                      </span>
                      <span className={`status-badge ${statusBadgeClass}`}>
                        {statusLabel}
                      </span>
                      <span className={`status-badge ${isPendingSync ? 'amber' : 'subtle'}`}>
                        {isPendingSync
                          ? `⏳ ${t('syncLocalBadge')}`
                          : `✓ ${t('syncDoneBadge')}`}
                      </span>
                      <strong>
                        {h.cropName} · {h.weightKg.toFixed(1)} kg{unitNote}
                      </strong>
                    </div>
                    <div
                      style={{
                        fontSize: '0.76rem',
                        color: 'var(--ink-secondary)',
                        marginTop: 3,
                      }}
                    >
                      {formatShortDate(h.harvestDate, language)} · {h.qualityGrade} ·{' '}
                      {h.operatorName}
                      {h.buyerName ? ` · ${h.buyerName}` : ''}
                      {status === 'credit' && h.creditDueDate
                        ? ` · ${t('dueDateLabel')}: ${formatShortDate(h.creditDueDate, language)}`
                        : ''}
                    </div>
                    <div className="mini-act-row">
                      {status === 'credit' && (
                        <button
                          type="button"
                          className="btn-compact btn-mark-paid"
                          style={{
                            background: 'var(--accent-seafoam)',
                            color: 'var(--ink-dark)',
                            borderColor: 'var(--ink-dark)',
                          }}
                          onClick={() => void handleMarkPaid(h)}
                        >
                          <Check size={13} weight="bold" aria-hidden="true" />
                          <span>{t('markPaidBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-compact btn-edit-harvest"
                        onClick={() => onEditHarvest(h)}
                      >
                        <PencilSimple size={13} weight="bold" aria-hidden="true" />
                        <span>{t('editBtn')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-compact btn-delete-harvest"
                        onClick={() => void handleDeleteHarvest(h)}
                      >
                        <Trash size={13} weight="bold" aria-hidden="true" />
                        <span>{t('deleteBtn')}</span>
                      </button>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        color:
                          status === 'stock' || status === 'loss'
                            ? 'var(--ink-secondary)'
                            : 'var(--badge-seafoam-ink)',
                      }}
                    >
                      {status === 'stock' || status === 'loss'
                        ? '—'
                        : `+${formatMoney(h.saleValueUsd)}`}
                    </div>
                    {h.photoDataUrl && (
                      <button
                        type="button"
                        className="btn-compact btn-preview-harvest-photo"
                        style={{ marginTop: 4 }}
                        aria-label={`Preview ${h.cropName} photo`}
                        onClick={() =>
                          setPreviewPhoto({
                            url: h.photoDataUrl!,
                            caption: `${h.cropName} · ${h.weightKg} kg`,
                          })
                        }
                      >
                        <ImageSquare size={14} weight="bold" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {ledgerFilter !== 'harvests' &&
            filteredExpenses.map((e) => {
              const isPendingSync = pendingLogIds.has(e.id);
              return (
                <div
                  key={e.id}
                  className="ledger-row-card"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-parchment-highlight)',
                    border: '1px solid var(--border-parchment)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="status-badge coral">
                        {t(`cat_${e.category}`)}
                      </span>
                      <span className={`status-badge ${isPendingSync ? 'amber' : 'subtle'}`}>
                        {isPendingSync
                          ? `⏳ ${t('syncLocalBadge')}`
                          : `✓ ${t('syncDoneBadge')}`}
                      </span>
                      <strong>{e.title}</strong>
                    </div>
                    <div
                      style={{
                        fontSize: '0.76rem',
                        color: 'var(--ink-secondary)',
                        marginTop: 3,
                      }}
                    >
                      {formatShortDate(e.incurredDate, language)} · {e.operatorName}
                      {e.vendor ? ` · ${e.vendor}` : ''}
                    </div>
                    <div className="mini-act-row">
                      <button
                        type="button"
                        className="btn-compact btn-edit-expense"
                        onClick={() => onEditExpense(e)}
                      >
                        <PencilSimple size={13} weight="bold" aria-hidden="true" />
                        <span>{t('editBtn')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-compact btn-delete-expense"
                        onClick={() => void handleDeleteExpense(e)}
                      >
                        <Trash size={13} weight="bold" aria-hidden="true" />
                        <span>{t('deleteBtn')}</span>
                      </button>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        color: 'var(--badge-coral-ink)',
                      }}
                    >
                      -{formatMoney(e.amountUsd)}
                    </div>
                    {e.photoDataUrl && (
                      <button
                        type="button"
                        className="btn-compact btn-preview-expense-photo"
                        style={{ marginTop: 4 }}
                        aria-label={`Preview ${e.title} receipt`}
                        onClick={() =>
                          setPreviewPhoto({
                            url: e.photoDataUrl!,
                            caption: `${e.title} · ${formatMoney(e.amountUsd)}`,
                          })
                        }
                      >
                        <ImageSquare size={14} weight="bold" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* WhatsApp Daily Recap Modal */}
      {waModalOpen && (
        <div
          id="wa-recap-modal"
          className="modal-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-recap-title"
          onClick={() => setWaModalOpen(false)}
        >
          <div
            className="parchment-card modal-dialog"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2
                id="wa-recap-title"
                style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.12rem' }}
              >
                📲 {t('waSheetTitle')}
              </h2>
              <button
                type="button"
                className="btn-compact"
                onClick={() => setWaModalOpen(false)}
              >
                <X size={16} weight="bold" aria-hidden="true" />
              </button>
            </div>
            <textarea
              id="wa-recap-textarea"
              className="form-textarea"
              rows={13}
              readOnly
              value={waRecapText}
              style={{
                width: '100%',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.78rem',
                lineHeight: 1.45,
                marginBottom: 14,
              }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                id="btn-copy-wa-recap"
                type="button"
                className="btn-tactile parchment"
                onClick={() => void copyWaRecap()}
              >
                <Copy size={16} weight="bold" aria-hidden="true" />
                <span>{t('waCopyBtn')}</span>
              </button>
              <a
                className="btn-tactile seafoam"
                style={{ textDecoration: 'none' }}
                href={`https://wa.me/?text=${encodeURIComponent(waRecapText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ChatCircleText size={16} weight="bold" aria-hidden="true" />
                <span>{t('waOpenBtn')}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {previewPhoto && (
        <div
          className="modal-scrim"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="parchment-card modal-dialog"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <strong>{previewPhoto.caption}</strong>
              <button
                type="button"
                className="btn-compact"
                onClick={() => setPreviewPhoto(null)}
              >
                {t('close')}
              </button>
            </div>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.caption}
              style={{
                width: '100%',
                borderRadius: 10,
                border: '2px solid var(--ink-dark)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
