import type {
  CropBatch,
  CropStage,
  ExpenseCategory,
  ExpenseEntry,
  Farm,
  FarmDatabaseSnapshot,
  HarvestLog,
  HarvestUnitType,
  InventoryItem,
} from '../types/farm.ts';

export const HARVEST_UNIT_DEFAULTS: Record<
  HarvestUnitType,
  { kg: number; labelId: string; labelEn: string }
> = {
  kg: { kg: 1, labelId: 'kg', labelEn: 'kg' },
  crate: { kg: 15, labelId: 'Peti', labelEn: 'Crate' },
  sack: { kg: 25, labelId: 'Karung', labelEn: 'Sack' },
  bunch: { kg: 0.5, labelId: 'Ikat', labelEn: 'Bunch' },
};

export function inferCropFamily(cropName: string): string {
  const s = (cropName || '').toLowerCase();
  if (/tomat|chili|cabai|pepper|terong|eggplant|kentang|potato/.test(s))
    return 'Solanaceae';
  if (/pea|kacang|buncis|bean|edamame|kedelai|soy/.test(s)) return 'Fabaceae';
  if (/squash|labu|timun|cucumber|melon|semangka|watermelon|zucchini/.test(s))
    return 'Cucurbitaceae';
  if (/lettuce|selada|romaine|endive/.test(s)) return 'Asteraceae';
  if (/daikon|lobak|wasabi|sawi|kubis|cabbage|brokoli|broccoli|kale|pakcoy/.test(s))
    return 'Brassicaceae';
  if (/garlic|bawang|onion|leek|shallot/.test(s)) return 'Amaryllidaceae';
  if (/basil|kemangi|mint|herb|oregano|thyme/.test(s)) return 'Lamiaceae';
  if (/yuzu|jeruk|citrus|lemon|lime|orange/.test(s)) return 'Rutaceae';
  if (/bayam|spinach|kangkung|amaranth/.test(s)) return 'Amaranthaceae';
  if (/jagung|corn|padi|rice/.test(s)) return 'Poaceae';
  return 'General';
}

export function buildPlotQuickLogUrl(farmId: string, plotId: string): string {
  const loc = (globalThis as { location?: { origin?: string } }).location;
  const origin = loc?.origin || 'http://localhost:5173';
  return `${origin}/?farm=${encodeURIComponent(farmId)}&plot=${encodeURIComponent(
    plotId
  )}&quicklog=1`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateUtc(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return Date.now();
  return Date.UTC(y, m - 1, d);
}

export function addDaysIso(isoDate: string, days: number): string {
  const baseMs = parseIsoDateUtc(isoDate);
  const next = new Date(baseMs + Math.round(days) * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDateUtc(fromIso);
  const b = parseIsoDateUtc(toIso);
  return Math.round((b - a) / 86_400_000);
}

export function formatDisplayDate(
  isoDate: string,
  language: 'en' | 'id' = 'en'
): string {
  const ms = parseIsoDateUtc(isoDate);
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ms));
}

export function formatShortDate(
  isoDate: string,
  language: 'en' | 'id' = 'en'
): string {
  const ms = parseIsoDateUtc(isoDate);
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ms));
}

export type DateFilterRange = 'all' | '7d' | '30d' | 'month' | 'custom';

export function isDateInRange(
  isoDate: string,
  range: DateFilterRange,
  fromIso = '',
  toIso = '',
  referenceDate: string = todayIsoDate()
): boolean {
  if (range === 'all') return true;
  if (range === '7d') return diffDaysIso(isoDate, referenceDate) <= 7 && diffDaysIso(isoDate, referenceDate) >= 0;
  if (range === '30d') return diffDaysIso(isoDate, referenceDate) <= 30 && diffDaysIso(isoDate, referenceDate) >= 0;
  if (range === 'month') return isoDate.slice(0, 7) === referenceDate.slice(0, 7);
  if (range === 'custom') {
    if (fromIso && isoDate < fromIso) return false;
    if (toIso && isoDate > toIso) return false;
    return true;
  }
  return true;
}

export interface BuyerReceivableGroup {
  buyerName: string;
  totalBilledUsd: number;
  totalPaidUsd: number;
  remainingUsd: number;
  earliestDueDate: string | null;
  overdueCount: number;
  logs: HarvestLog[];
}

export function computeBuyerReceivables(
  harvests: HarvestLog[],
  referenceDate: string = todayIsoDate()
): BuyerReceivableGroup[] {
  const map = new Map<string, BuyerReceivableGroup>();
  for (const h of harvests) {
    if ((h.saleStatus ?? 'paid') !== 'credit') continue;
    const paid = Math.min(h.saleValueUsd, Math.max(0, Number(h.amountPaidUsd ?? 0)));
    const remaining = Math.max(0, Number((h.saleValueUsd - paid).toFixed(2)));
    if (remaining <= 0.005) continue;
    const key = (h.buyerName || '').trim() || 'Umum / Direct Buyer';
    const existing = map.get(key) ?? {
      buyerName: key,
      totalBilledUsd: 0,
      totalPaidUsd: 0,
      remainingUsd: 0,
      earliestDueDate: null,
      overdueCount: 0,
      logs: [],
    };
    existing.totalBilledUsd = Number((existing.totalBilledUsd + h.saleValueUsd).toFixed(2));
    existing.totalPaidUsd = Number((existing.totalPaidUsd + paid).toFixed(2));
    existing.remainingUsd = Number((existing.remainingUsd + remaining).toFixed(2));
    if (h.creditDueDate) {
      if (!existing.earliestDueDate || h.creditDueDate < existing.earliestDueDate) {
        existing.earliestDueDate = h.creditDueDate;
      }
      if (diffDaysIso(referenceDate, h.creditDueDate) < 0) {
        existing.overdueCount += 1;
      }
    }
    existing.logs.push(h);
    map.set(key, existing);
  }
  return [...map.values()].sort((a, b) => b.remainingUsd - a.remainingUsd);
}

export interface BatchComputedMetrics {
  estimatedHarvestDate: string;
  elapsedDays: number;
  daysRemaining: number;
  growthProgressPercent: number;
  nextFertilizerDate: string;
  daysUntilFertilizer: number;
  isFertilizerDue: boolean;
  isFertilizerOverdue: boolean;
  isReadyWindow: boolean;
}

export function computeBatchMetrics(
  batch: Pick<
    CropBatch,
    | 'stage'
    | 'plantedDate'
    | 'baseGrowthDays'
    | 'fertilizerIntervalDays'
    | 'lastFertilizedDate'
  >,
  referenceDate: string = todayIsoDate()
): BatchComputedMetrics {
  const safeGrowthDays = Math.max(1, batch.baseGrowthDays);
  const safeInterval = Math.max(1, batch.fertilizerIntervalDays);
  const estimatedHarvestDate = addDaysIso(batch.plantedDate, safeGrowthDays);
  const elapsedRaw = diffDaysIso(batch.plantedDate, referenceDate);
  const elapsedDays = Math.max(0, elapsedRaw);
  const daysRemaining = diffDaysIso(referenceDate, estimatedHarvestDate);

  let growthProgressPercent = Math.min(
    100,
    Math.max(0, Math.round((elapsedDays / safeGrowthDays) * 100))
  );
  if (batch.stage === 'to_plant') {
    growthProgressPercent = 0;
  } else if (batch.stage === 'harvested') {
    growthProgressPercent = 100;
  } else if (batch.stage === 'ready_to_harvest' && growthProgressPercent < 92) {
    growthProgressPercent = 95;
  }

  const anchorDate = batch.lastFertilizedDate || batch.plantedDate;
  const nextFertilizerDate = addDaysIso(anchorDate, safeInterval);
  const daysUntilFertilizer = diffDaysIso(referenceDate, nextFertilizerDate);

  const activeLifecycle =
    batch.stage !== 'harvested' && batch.stage !== 'to_plant';
  const isFertilizerOverdue = activeLifecycle && daysUntilFertilizer < 0;
  const isFertilizerDue =
    batch.stage === 'fertilizing_due' ||
    (activeLifecycle && daysUntilFertilizer <= 1);
  const isReadyWindow =
    batch.stage === 'ready_to_harvest' ||
    (activeLifecycle && daysRemaining <= 3);

  return {
    estimatedHarvestDate,
    elapsedDays,
    daysRemaining,
    growthProgressPercent,
    nextFertilizerDate,
    daysUntilFertilizer,
    isFertilizerDue,
    isFertilizerOverdue,
    isReadyWindow,
  };
}

export const STAGE_LABELS: Record<CropStage, string> = {
  to_plant: 'To Plant',
  growing: 'Growing',
  fertilizing_due: 'Fertilizing Due',
  ready_to_harvest: 'Ready to Harvest',
  harvested: 'Harvested',
};

export const STAGE_ORDER: CropStage[] = [
  'to_plant',
  'growing',
  'fertilizing_due',
  'ready_to_harvest',
  'harvested',
];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  seeds: 'Seeds & Starts',
  fertilizers: 'Fertilizers & Compost',
  pesticides: 'Pest & Bio-Control',
  tools: 'Tools & Irrigation',
  labor: 'Field Labor',
  utilities: 'Water & Utilities',
};

export interface BatchCostYieldSummary {
  batchId: string;
  batchCode: string;
  cropName: string;
  variety: string;
  plotCode: string;
  stage: CropStage;
  harvestedKg: number;
  targetYieldKg: number;
  targetPct: number;
  directExpensesUsd: number;
  allocatedSharedUsd: number;
  totalAllocatedCostUsd: number;
  revenueUsd: number;
  netProfitUsd: number;
  costPerKgUsd: number | null;
  revenuePerKgUsd: number | null;
  gradeASharePercent: number;
}

export interface FarmKpiSummary {
  totalPlots: number;
  activePlots: number;
  utilizationPercent: number;
  attentionPlotsCount: number;
  upcomingHarvestsCount: number;
  readyNowCount: number;
  fertilizerAlertsCount: number;
  totalExpensesUsd: number;
  totalYieldKg: number;
  totalRevenueUsd: number;
  paidRevenueUsd: number;
  creditRevenueUsd: number;
  unsoldStockKg: number;
  lossKg: number;
  lowStockItems: InventoryItem[];
  todayTaskCount: number;
  netProfitUsd: number;
  costPerKgUsd: number | null;
  avgSalePerKgUsd: number | null;
  gradeAPercent: number;
  expensesByCategory: Record<ExpenseCategory, number>;
  batchAnalytics: BatchCostYieldSummary[];
}

export function computeFarmAnalytics(
  snapshot: FarmDatabaseSnapshot,
  farmId: string,
  referenceDate: string = todayIsoDate(),
  harvestsOverride?: HarvestLog[],
  expensesOverride?: ExpenseEntry[]
): FarmKpiSummary {
  const plots = snapshot.plots.filter((p) => p.farmId === farmId);
  const batches = snapshot.cropBatches.filter((b) => b.farmId === farmId);
  const harvests =
    harvestsOverride ?? snapshot.harvestLogs.filter((h) => h.farmId === farmId);
  const expenses =
    expensesOverride ?? snapshot.expenses.filter((e) => e.farmId === farmId);
  const farmInventory = (snapshot.inventory ?? []).filter(
    (item) => item.farmId === farmId || !item.farmId
  );
  const lowStockItems = farmInventory.filter(
    (item) => Number(item.qty) <= Number(item.lowAt || 0)
  );

  const plotMap = new Map(plots.map((p) => [p.id, p]));

  const totalPlots = plots.length;
  const activePlots = plots.filter(
    (p) => p.activeBatchId !== null && p.healthStatus !== 'fallow'
  ).length;
  const utilizationPercent =
    totalPlots > 0 ? Math.round((activePlots / totalPlots) * 100) : 0;

  const attentionPlotsCount = plots.filter(
    (p) =>
      p.pestAlert ||
      p.healthStatus === 'attention' ||
      p.healthStatus === 'critical'
  ).length;

  let upcomingHarvestsCount = 0;
  let readyNowCount = 0;
  let fertilizerAlertsCount = 0;

  for (const batch of batches) {
    if (batch.stage === 'harvested') continue;
    const metrics = computeBatchMetrics(batch, referenceDate);
    if (batch.stage === 'ready_to_harvest' || metrics.daysRemaining <= 0) {
      readyNowCount += 1;
      upcomingHarvestsCount += 1;
    } else if (metrics.daysRemaining <= 10) {
      upcomingHarvestsCount += 1;
    }
    if (metrics.isFertilizerDue) {
      fertilizerAlertsCount += 1;
    }
  }

  const expensesByCategory: Record<ExpenseCategory, number> = {
    seeds: 0,
    fertilizers: 0,
    pesticides: 0,
    tools: 0,
    labor: 0,
    utilities: 0,
  };

  let totalExpensesUsd = 0;
  let sharedFarmOverheadUsd = 0;
  const directByBatch = new Map<string, number>();

  for (const exp of expenses) {
    totalExpensesUsd += exp.amountUsd;
    expensesByCategory[exp.category] =
      (expensesByCategory[exp.category] ?? 0) + exp.amountUsd;
    if (exp.batchId) {
      directByBatch.set(
        exp.batchId,
        (directByBatch.get(exp.batchId) ?? 0) + exp.amountUsd
      );
    } else {
      sharedFarmOverheadUsd += exp.amountUsd;
    }
  }

  let totalYieldKg = 0;
  let totalRevenueUsd = 0;
  let paidRevenueUsd = 0;
  let creditRevenueUsd = 0;
  let unsoldStockKg = 0;
  let lossKg = 0;
  let gradeAKg = 0;

  const harvestsByBatch = new Map<string, HarvestLog[]>();
  for (const h of harvests) {
    const status = h.saleStatus ?? 'paid';
    totalYieldKg += h.weightKg;
    if (status === 'stock') {
      unsoldStockKg += h.weightKg;
    } else if (status === 'loss') {
      lossKg += h.weightKg;
    } else if (status === 'credit') {
      const partialPaid = Math.min(
        h.saleValueUsd,
        Math.max(0, Number(h.amountPaidUsd ?? 0))
      );
      const remaining = Math.max(0, h.saleValueUsd - partialPaid);
      paidRevenueUsd += partialPaid;
      creditRevenueUsd += remaining;
      totalRevenueUsd += h.saleValueUsd;
    } else {
      paidRevenueUsd += h.saleValueUsd;
      totalRevenueUsd += h.saleValueUsd;
    }
    if (h.qualityGrade === 'Grade A') {
      gradeAKg += h.weightKg;
    }
    const list = harvestsByBatch.get(h.batchId) ?? [];
    list.push(h);
    harvestsByBatch.set(h.batchId, list);
  }

  const batchCount = Math.max(1, batches.length);
  const perBatchSharedOverhead = sharedFarmOverheadUsd / batchCount;

  const batchAnalytics: BatchCostYieldSummary[] = batches
    .map((batch) => {
      const batchHarvests = harvestsByBatch.get(batch.id) ?? [];
      const harvestedKg = batchHarvests.reduce((s, h) => s + h.weightKg, 0);
      const revenueUsd = batchHarvests.reduce(
        (s, h) =>
          (h.saleStatus ?? 'paid') === 'stock' ||
          (h.saleStatus ?? 'paid') === 'loss'
            ? s
            : s + h.saleValueUsd,
        0
      );
      const batchGradeAKg = batchHarvests
        .filter((h) => h.qualityGrade === 'Grade A')
        .reduce((s, h) => s + h.weightKg, 0);

      const directExpensesUsd = directByBatch.get(batch.id) ?? 0;
      const allocatedSharedUsd = perBatchSharedOverhead;
      const totalAllocatedCostUsd = directExpensesUsd + allocatedSharedUsd;
      const netProfitUsd = revenueUsd - totalAllocatedCostUsd;
      const targetPct =
        batch.targetYieldKg > 0
          ? Math.round((harvestedKg / batch.targetYieldKg) * 100)
          : 0;

      return {
        batchId: batch.id,
        batchCode: batch.batchCode,
        cropName: batch.cropName,
        variety: batch.variety,
        plotCode: plotMap.get(batch.plotId)?.code ?? 'Unassigned',
        stage: batch.stage,
        harvestedKg: Number(harvestedKg.toFixed(2)),
        targetYieldKg: batch.targetYieldKg,
        targetPct,
        directExpensesUsd: Number(directExpensesUsd.toFixed(2)),
        allocatedSharedUsd: Number(allocatedSharedUsd.toFixed(2)),
        totalAllocatedCostUsd: Number(totalAllocatedCostUsd.toFixed(2)),
        revenueUsd: Number(revenueUsd.toFixed(2)),
        netProfitUsd: Number(netProfitUsd.toFixed(2)),
        costPerKgUsd:
          harvestedKg > 0
            ? Number((totalAllocatedCostUsd / harvestedKg).toFixed(2))
            : null,
        revenuePerKgUsd:
          harvestedKg > 0 ? Number((revenueUsd / harvestedKg).toFixed(2)) : null,
        gradeASharePercent:
          harvestedKg > 0 ? Math.round((batchGradeAKg / harvestedKg) * 100) : 0,
      };
    })
    .sort((a, b) => b.netProfitUsd - a.netProfitUsd);

  const netProfitUsd = totalRevenueUsd - totalExpensesUsd;
  const costPerKgUsd =
    totalYieldKg > 0 ? Number((totalExpensesUsd / totalYieldKg).toFixed(2)) : null;
  const avgSalePerKgUsd =
    totalYieldKg > 0 ? Number((totalRevenueUsd / totalYieldKg).toFixed(2)) : null;
  const gradeAPercent =
    totalYieldKg > 0 ? Math.round((gradeAKg / totalYieldKg) * 100) : 0;

  return {
    totalPlots,
    activePlots,
    utilizationPercent,
    attentionPlotsCount,
    upcomingHarvestsCount,
    readyNowCount,
    fertilizerAlertsCount,
    totalExpensesUsd: Number(totalExpensesUsd.toFixed(2)),
    totalYieldKg: Number(totalYieldKg.toFixed(2)),
    totalRevenueUsd: Number(totalRevenueUsd.toFixed(2)),
    paidRevenueUsd: Number(paidRevenueUsd.toFixed(2)),
    creditRevenueUsd: Number(creditRevenueUsd.toFixed(2)),
    unsoldStockKg: Number(unsoldStockKg.toFixed(2)),
    lossKg: Number(lossKg.toFixed(2)),
    lowStockItems,
    todayTaskCount: fertilizerAlertsCount + readyNowCount + lowStockItems.length,
    netProfitUsd: Number(netProfitUsd.toFixed(2)),
    costPerKgUsd,
    avgSalePerKgUsd,
    gradeAPercent,
    expensesByCategory,
    batchAnalytics,
  };
}

export function buildWhatsAppRecapText(
  farm: Farm,
  batches: CropBatch[],
  kpis: FarmKpiSummary,
  formatMoney: (usd: number, compact?: boolean) => string,
  language: 'en' | 'id'
): string {
  const today = todayIsoDate();
  const isId = language === 'id';
  const active = batches.filter((b) => b.stage !== 'harvested');
  const dueFeeds = active.filter((b) => computeBatchMetrics(b, today).isFertilizerDue);
  const ready = active.filter(
    (b) => b.stage === 'ready_to_harvest' || computeBatchMetrics(b, today).daysRemaining <= 0
  );

  const lines: string[] = [
    isId
      ? `🌱 *REKAP KEBUN HARIAN — ${farm.name} (${farm.code})*`
      : `🌱 *DAILY FARM RECAP — ${farm.name} (${farm.code})*`,
    `📅 ${formatDisplayDate(today, language)}`,
    '',
    isId ? '*📊 Ringkasan Panen & Kas:*' : '*📊 Harvest & Financial Summary:*',
    `• ${isId ? 'Total Panen' : 'Total Harvest'}: ${kpis.totalYieldKg.toFixed(1)} kg (Grade A: ${kpis.gradeAPercent}%)`,
    `• ${isId ? 'Terjual Lunas' : 'Paid Sales'}: ${formatMoney(kpis.paidRevenueUsd)}`,
    `• ${isId ? 'Piutang Tempo' : 'Credit Due'}: ${formatMoney(kpis.creditRevenueUsd)}`,
    `• ${isId ? 'Stok Belum Terjual' : 'Unsold Stock'}: ${kpis.unsoldStockKg.toFixed(1)} kg | ${isId ? 'Susut' : 'Loss'}: ${kpis.lossKg.toFixed(1)} kg`,
    `• ${isId ? 'Total Modal' : 'Total Capital'}: ${formatMoney(kpis.totalExpensesUsd)}`,
    `• ${isId ? 'Laba Bersih' : 'Net Profit'}: ${kpis.netProfitUsd >= 0 ? '+' : ''}${formatMoney(kpis.netProfitUsd)}`,
    `• HPP/kg: ${kpis.costPerKgUsd !== null ? `${formatMoney(kpis.costPerKgUsd)}/kg` : '—'}`,
    '',
    isId ? '*⚡ Tugas Lapangan Hari Ini:*' : '*⚡ Today Field Tasks:*',
    `• ${isId ? 'Perlu Pupuk' : 'Fertilizer Due'}: ${dueFeeds.length} (${dueFeeds.map((b) => b.cropName).join(', ') || '-'})`,
    `• ${isId ? 'Siap Panen' : 'Ready to Harvest'}: ${ready.length} (${ready.map((b) => b.cropName).join(', ') || '-'})`,
    `• ${isId ? 'Stok Gudang Menipis' : 'Low Stock Alerts'}: ${kpis.lowStockItems.length} (${kpis.lowStockItems.map((i) => `${i.name} ${i.qty} ${i.unit}`).join(', ') || '-'})`,
  ];

  return lines.join('\n');
}

export function formatUsd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function exportLedgerCsv(
  harvests: HarvestLog[],
  expenses: ExpenseEntry[],
  farmName: string
): string {
  const rows: string[][] = [
    [
      'Record Type',
      'Farm',
      'Date',
      'Category / Crop',
      'Variety / Vendor',
      'Weight (kg)',
      'Quality Grade',
      'Revenue (USD)',
      'Expense (USD)',
      'Operator',
      'Notes',
    ],
  ];

  for (const h of harvests) {
    rows.push([
      'HARVEST',
      farmName,
      h.harvestDate,
      h.cropName,
      h.variety,
      h.weightKg.toFixed(2),
      h.qualityGrade,
      h.saleValueUsd.toFixed(2),
      '0.00',
      h.operatorName,
      h.notes.replace(/"/g, '""'),
    ]);
  }

  for (const e of expenses) {
    rows.push([
      'EXPENSE',
      farmName,
      e.incurredDate,
      EXPENSE_CATEGORY_LABELS[e.category],
      e.vendor || e.title,
      '0.00',
      '-',
      '0.00',
      e.amountUsd.toFixed(2),
      e.operatorName,
      `${e.title}${e.notes ? ' — ' + e.notes : ''}`.replace(/"/g, '""'),
    ]);
  }

  return rows
    .map((cols) => cols.map((c) => `"${c}"`).join(','))
    .join('\n');
}
