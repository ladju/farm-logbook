import React, { lazy, Suspense, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  Calculator,
  ChartBar,
  DeviceMobile,
  Kanban,
  Lightning,
  MagnifyingGlass,
  MapTrifold,
  QrCode,
  Rows,
  X,
} from '@phosphor-icons/react';
import { FarmKpiStrip } from './components/FarmKpiStrip';
import {
  FieldQuickLogBar,
  type MainTabKey,
  type QuickLogKind,
} from './components/FieldQuickLogBar';
import { KanbanLifecycleBoard } from './components/KanbanLifecycleBoard';
import { PlotGridMap } from './components/PlotGridMap';
import { TopExpeditionBar } from './components/TopExpeditionBar';
import { FarmSyncProvider } from './context/FarmSyncContext';
import { useFarmSync } from './context/farmSyncShared';
import type { CropBatch, ExpenseEntry, Farm, HarvestLog } from './types/farm';
import { computeFarmAnalytics } from './utils/cropCalculator';
import { usePwaInstall } from './hooks/usePwaInstall';

const AnalyticsYieldView = lazy(() =>
  import('./components/AnalyticsYieldView').then((m) => ({
    default: m.AnalyticsYieldView,
  }))
);
const HarvestCalculatorView = lazy(() =>
  import('./components/HarvestCalculatorView').then((m) => ({
    default: m.HarvestCalculatorView,
  }))
);
const QrLabelsAndCrewView = lazy(() =>
  import('./components/QrLabelsAndCrewView').then((m) => ({
    default: m.QrLabelsAndCrewView,
  }))
);
const TodayQueueView = lazy(() =>
  import('./components/TodayQueueView').then((m) => ({
    default: m.TodayQueueView,
  }))
);
const PlotInspectorDrawer = lazy(() =>
  import('./components/PlotInspectorDrawer').then((m) => ({
    default: m.PlotInspectorDrawer,
  }))
);
const QuickLogModal = lazy(() =>
  import('./components/QuickLogModal').then((m) => ({
    default: m.QuickLogModal,
  }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  }))
);
const CreateFarmModal = lazy(() =>
  import('./components/FarmAndBatchModals').then((m) => ({
    default: m.CreateFarmModal,
  }))
);
const CreateBatchModal = lazy(() =>
  import('./components/FarmAndBatchModals').then((m) => ({
    default: m.CreateBatchModal,
  }))
);
const AddOperatorModal = lazy(() =>
  import('./components/FarmAndBatchModals').then((m) => ({
    default: m.AddOperatorModal,
  }))
);

type BoardSubView = 'both' | 'kanban' | 'grid' | 'today';

const LazyFallback: React.FC = () => (
  <div
    className="parchment-card"
    style={{ padding: 24, textAlign: 'center', fontWeight: 600 }}
  >
    …
  </div>
);

const ExpeditionWorkspace: React.FC = () => {
  const {
    snapshot,
    language,
    t,
    roleMode,
    activeFarmId,
    selectedPlotId,
    setSelectedPlotId,
    toasts,
    dismissToast,
    resetDemoDatabase,
  } = useFarmSync();
  const isId = language === 'id';

  const [activeTab, setActiveTab] = useState<MainTabKey>('board');
  const [boardSubView, setBoardSubView] = useState<BoardSubView>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'grid' : 'both'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');

  const effectiveTab: MainTabKey =
    roleMode === 'worker' && activeTab === 'analytics' ? 'board' : activeTab;

  const { canPromptInstall, triggerInstall } = usePwaInstall();
  const [dismissedInstallBanner, setDismissedInstallBanner] =
    useState<boolean>(false);

  // Modals & Drawers
  const [qrFocusedDrawer, setQrFocusedDrawer] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('quicklog') === '1';
  });
  const [quickLogModal, setQuickLogModal] = useState<{
    kind: QuickLogKind;
    batchId?: string | null;
    bulkBatchIds?: string[];
    editHarvest?: HarvestLog | null;
    editExpense?: ExpenseEntry | null;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const ql = new URLSearchParams(window.location.search).get('quicklog');
    if (ql === 'harvest' || ql === 'fertilizer' || ql === 'expense') {
      return { kind: ql };
    }
    return null;
  });
  const [showNewFarmModal, setShowNewFarmModal] = useState<boolean>(false);
  const [editingFarm, setEditingFarm] = useState<Farm | null>(null);
  const [newBatchPlotId, setNewBatchPlotId] = useState<string | null | undefined>(
    undefined
  );
  const [editingBatch, setEditingBatch] = useState<CropBatch | null>(null);
  const [showCrewModal, setShowCrewModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [settingsInitialStock, setSettingsInitialStock] =
    useState<boolean>(false);

  const activeFarm = useMemo(
    () =>
      snapshot.farms.find((f) => f.id === activeFarmId) ?? snapshot.farms[0],
    [snapshot.farms, activeFarmId]
  );

  const farmPlots = useMemo(
    () => snapshot.plots.filter((p) => p.farmId === activeFarm.id),
    [snapshot.plots, activeFarm.id]
  );

  const farmBatches = useMemo(
    () => snapshot.cropBatches.filter((b) => b.farmId === activeFarm.id),
    [snapshot.cropBatches, activeFarm.id]
  );

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return farmBatches;
    return farmBatches.filter(
      (b) =>
        b.cropName.toLowerCase().includes(q) ||
        b.variety.toLowerCase().includes(q) ||
        b.batchCode.toLowerCase().includes(q)
    );
  }, [farmBatches, searchQuery]);

  const plotsById = useMemo(
    () => new Map(farmPlots.map((p) => [p.id, p])),
    [farmPlots]
  );

  const batchesById = useMemo(
    () => new Map(farmBatches.map((b) => [b.id, b])),
    [farmBatches]
  );

  const farmFertilizerLogs = useMemo(
    () => snapshot.fertilizerLogs.filter((f) => f.farmId === activeFarm.id),
    [snapshot.fertilizerLogs, activeFarm.id]
  );

  const farmHarvestLogs = useMemo(
    () => snapshot.harvestLogs.filter((h) => h.farmId === activeFarm.id),
    [snapshot.harvestLogs, activeFarm.id]
  );

  const farmExpenses = useMemo(
    () => snapshot.expenses.filter((e) => e.farmId === activeFarm.id),
    [snapshot.expenses, activeFarm.id]
  );

  const farmActivityLogs = useMemo(
    () => snapshot.activityLogs.filter((a) => a.farmId === activeFarm.id),
    [snapshot.activityLogs, activeFarm.id]
  );

  const kpis = useMemo(
    () => computeFarmAnalytics(snapshot, activeFarm.id),
    [snapshot, activeFarm.id]
  );

  const inspectedPlot = selectedPlotId
    ? snapshot.plots.find((p) => p.id === selectedPlotId) ?? null
    : null;

  const inspectedBatch =
    inspectedPlot && inspectedPlot.activeBatchId
      ? snapshot.cropBatches.find((b) => b.id === inspectedPlot.activeBatchId)
      : undefined;

  const openPlotInspector = (plotId: string, showQr = false) => {
    setQrFocusedDrawer(showQr);
    setSelectedPlotId(plotId);
  };

  return (
    <div className="app-shell">
      <TopExpeditionBar
        onOpenNewFarm={() => {
          setEditingFarm(null);
          setShowNewFarmModal(true);
        }}
        onOpenSettings={() => {
          setSettingsInitialStock(false);
          setShowSettingsModal(true);
        }}
      />

      {/* Desktop Sub-Navigation Strip (Replaced by Thumb Bottom Nav on Phones) */}
      <div className="nav-tabs-strip">
        <div className="nav-tabs-inner">
          <div className="nav-tabs-list" role="tablist" aria-label="Workspace Views">
            <button
              id="tab-dual-board"
              role="tab"
              aria-selected={effectiveTab === 'board'}
              type="button"
              className={`nav-tab-btn ${effectiveTab === 'board' ? 'active' : ''}`}
              onClick={() => setActiveTab('board')}
            >
              <Kanban size={18} weight="bold" aria-hidden="true" />
              <span>{t('navBoard')}</span>
              <span className="tab-count-chip">{farmBatches.length}</span>
            </button>

            <button
              id="tab-harvest-calculator"
              role="tab"
              aria-selected={effectiveTab === 'calculator'}
              type="button"
              className={`nav-tab-btn ${
                effectiveTab === 'calculator' ? 'active' : ''
              }`}
              onClick={() => setActiveTab('calculator')}
            >
              <Calculator size={18} weight="bold" aria-hidden="true" />
              <span>{t('navCalculator')}</span>
              {kpis.fertilizerAlertsCount > 0 && (
                <span className="tab-count-chip alert">
                  {kpis.fertilizerAlertsCount}
                </span>
              )}
            </button>

            {roleMode !== 'worker' && (
              <button
                id="tab-yield-analytics"
                role="tab"
                aria-selected={effectiveTab === 'analytics'}
                type="button"
                className={`nav-tab-btn ${
                  effectiveTab === 'analytics' ? 'active' : ''
                }`}
                onClick={() => setActiveTab('analytics')}
              >
                <ChartBar size={18} weight="bold" aria-hidden="true" />
                <span>{t('navAnalytics')}</span>
              </button>
            )}

            <button
              id="tab-qr-crew"
              role="tab"
              aria-selected={effectiveTab === 'qr_crew'}
              type="button"
              className={`nav-tab-btn ${effectiveTab === 'qr_crew' ? 'active' : ''}`}
              onClick={() => setActiveTab('qr_crew')}
            >
              <QrCode size={18} weight="bold" aria-hidden="true" />
              <span>{t('navQrCrew')}</span>
            </button>
          </div>

          <button
            id="btn-reset-demo"
            type="button"
            className="btn-ocean-ghost"
            style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={() => void resetDemoDatabase()}
          >
            <ArrowCounterClockwise size={14} weight="bold" aria-hidden="true" />
            <span>{t('resetData')}</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="expedition-container">
        {canPromptInstall && !dismissedInstallBanner && (
          <div
            id="pwa-install-banner"
            className="parchment-card"
            style={{
              padding: '10px 14px',
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <DeviceMobile size={20} weight="duotone" aria-hidden="true" />
              <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                {isId
                  ? 'Pasang Pelagic Grove di layar utama HP untuk akses offline instan'
                  : 'Install Pelagic Grove to your phone home screen for instant offline use'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                id="btn-banner-install-pwa"
                type="button"
                className="btn-tactile seafoam"
                style={{ minHeight: 38, padding: '6px 12px', fontSize: '0.82rem' }}
                onClick={() => void triggerInstall()}
              >
                {isId ? 'Pasang Aplikasi' : 'Install App'}
              </button>
              <button
                type="button"
                className="btn-compact"
                aria-label="Dismiss install banner"
                onClick={() => setDismissedInstallBanner(true)}
              >
                <X size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <FarmKpiStrip
          kpis={kpis}
          onJumpToProfit={
            roleMode !== 'worker' ? () => setActiveTab('analytics') : undefined
          }
        />

        {effectiveTab === 'board' && (
          <div>
            <div className="section-toolbar">
              <div
                className="segmented-toggle"
                role="group"
                aria-label="Dual Tracking View Switcher"
              >
                <button
                  id="subview-grid"
                  type="button"
                  className={`segmented-btn ${
                    boardSubView === 'grid' ? 'active' : ''
                  }`}
                  onClick={() => setBoardSubView('grid')}
                >
                  <MapTrifold size={16} weight="bold" aria-hidden="true" />
                  <span>{activeFarm.plotPrefix} Grid</span>
                </button>
                <button
                  id="subview-kanban"
                  type="button"
                  className={`segmented-btn ${
                    boardSubView === 'kanban' ? 'active' : ''
                  }`}
                  onClick={() => setBoardSubView('kanban')}
                >
                  <Kanban size={16} weight="bold" aria-hidden="true" />
                  <span>Kanban</span>
                </button>
                <button
                  id="subview-today"
                  type="button"
                  className={`segmented-btn ${
                    boardSubView === 'today' ? 'active' : ''
                  }`}
                  onClick={() => setBoardSubView('today')}
                >
                  <Lightning size={16} weight="bold" aria-hidden="true" />
                  <span>
                    {t('subToday')}
                    {kpis.todayTaskCount > 0 ? ` (${kpis.todayTaskCount})` : ''}
                  </span>
                </button>
                <button
                  id="subview-both"
                  type="button"
                  className={`segmented-btn desktop-only-flex ${
                    boardSubView === 'both' ? 'active' : ''
                  }`}
                  onClick={() => setBoardSubView('both')}
                >
                  <Rows size={16} weight="bold" aria-hidden="true" />
                  <span>{isId ? 'Gabung' : 'Split'}</span>
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  background: 'var(--bg-ocean-panel)',
                  border: '1.5px solid var(--border-slate)',
                  borderRadius: 10,
                  padding: '4px 12px',
                  minHeight: 42,
                }}
              >
                <MagnifyingGlass
                  size={16}
                  color="var(--text-on-ocean-muted)"
                  aria-hidden="true"
                />
                <input
                  id="crop-batch-search"
                  aria-label="Filter crop batches"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isId ? 'Cari tanaman…' : 'Filter…'}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-on-ocean)',
                    outline: 'none',
                    minWidth: 140,
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear filter"
                    onClick={() => setSearchQuery('')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-on-ocean-muted)',
                      padding: 2,
                    }}
                  >
                    <X size={14} weight="bold" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {boardSubView === 'today' ? (
              <Suspense fallback={<LazyFallback />}>
                <TodayQueueView
                  batches={filteredBatches}
                  plotsById={plotsById}
                  lowStockItems={kpis.lowStockItems}
                  onQuickFertilizeBatch={(batch) =>
                    setQuickLogModal({ kind: 'fertilizer', batchId: batch.id })
                  }
                  onBulkFeedDue={(batchIds) =>
                    setQuickLogModal({
                      kind: 'fertilizer',
                      batchId: batchIds[0],
                      bulkBatchIds: batchIds,
                    })
                  }
                  onQuickHarvestBatch={(batch) =>
                    setQuickLogModal({ kind: 'harvest', batchId: batch.id })
                  }
                  onOpenStockManager={() => {
                    setSettingsInitialStock(true);
                    setShowSettingsModal(true);
                  }}
                />
              </Suspense>
            ) : (
              <div className="dual-tracking-layout">
                {(boardSubView === 'both' || boardSubView === 'grid') && (
                  <PlotGridMap
                    farm={activeFarm}
                    plots={farmPlots}
                    batchesById={batchesById}
                    onInspectPlot={(plotId) => openPlotInspector(plotId, false)}
                    onPlantInPlot={(plotId) => {
                      setEditingBatch(null);
                      setNewBatchPlotId(plotId);
                    }}
                    onShowPlotQr={(plotId) => openPlotInspector(plotId, true)}
                    onEditFarm={
                      roleMode !== 'worker'
                        ? () => {
                            setEditingFarm(activeFarm);
                            setShowNewFarmModal(true);
                          }
                        : undefined
                    }
                  />
                )}

                {(boardSubView === 'both' || boardSubView === 'kanban') && (
                  <KanbanLifecycleBoard
                    batches={filteredBatches}
                    plotsById={plotsById}
                    onInspectPlot={(plotId) => openPlotInspector(plotId, false)}
                    onQuickFertilizeBatch={(batch) =>
                      setQuickLogModal({ kind: 'fertilizer', batchId: batch.id })
                    }
                    onQuickHarvestBatch={(batch) =>
                      setQuickLogModal({ kind: 'harvest', batchId: batch.id })
                    }
                    onShowPlotQr={(plotId) => openPlotInspector(plotId, true)}
                    onOpenNewBatch={() => {
                      setEditingBatch(null);
                      setNewBatchPlotId(null);
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {effectiveTab === 'calculator' && (
          <Suspense fallback={<LazyFallback />}>
            <HarvestCalculatorView
              farmId={activeFarm.id}
              plots={farmPlots}
              batches={farmBatches}
              fertilizerLogs={farmFertilizerLogs}
              onQuickFertilizeBatch={(batch) =>
                setQuickLogModal({ kind: 'fertilizer', batchId: batch.id })
              }
              onQuickHarvestBatch={(batch) =>
                setQuickLogModal({ kind: 'harvest', batchId: batch.id })
              }
            />
          </Suspense>
        )}

        {effectiveTab === 'analytics' && (
          <Suspense fallback={<LazyFallback />}>
            <AnalyticsYieldView
              farm={activeFarm}
              batches={farmBatches}
              kpis={kpis}
              harvestLogs={farmHarvestLogs}
              expenses={farmExpenses}
              onOpenQuickHarvest={() => setQuickLogModal({ kind: 'harvest' })}
              onOpenQuickExpense={() => setQuickLogModal({ kind: 'expense' })}
              onEditHarvest={(log) =>
                setQuickLogModal({
                  kind: 'harvest',
                  batchId: log.batchId,
                  editHarvest: log,
                })
              }
              onEditExpense={(expense) =>
                setQuickLogModal({
                  kind: 'expense',
                  batchId: expense.batchId,
                  editExpense: expense,
                })
              }
            />
          </Suspense>
        )}

        {effectiveTab === 'qr_crew' && (
          <Suspense fallback={<LazyFallback />}>
            <QrLabelsAndCrewView
              farm={activeFarm}
              plots={farmPlots}
              batchesById={batchesById}
              activityLogs={farmActivityLogs}
              onSimulateQrScan={(plotId) => openPlotInspector(plotId, true)}
            />
          </Suspense>
        )}
      </main>

      {/* Bottom-Anchored Field Quick-Log + Mobile Navigation Bar */}
      <FieldQuickLogBar
        activeTab={effectiveTab}
        feedAlertsCount={kpis.fertilizerAlertsCount}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenQuickLog={(kind) => setQuickLogModal({ kind })}
      />

      {/* Plot Inspector & QR Mobile Scan Drawer */}
      {inspectedPlot && (
        <Suspense fallback={null}>
          <PlotInspectorDrawer
            key={`${inspectedPlot.id}-${inspectedPlot.updatedAt}-${qrFocusedDrawer ? 'qr' : 'std'}`}
            farm={
              snapshot.farms.find((f) => f.id === inspectedPlot.farmId) ??
              activeFarm
            }
            plot={inspectedPlot}
            batch={inspectedBatch}
            fertilizerLogs={snapshot.fertilizerLogs.filter(
              (f) => f.plotId === inspectedPlot.id
            )}
            harvestLogs={snapshot.harvestLogs.filter(
              (h) => h.plotId === inspectedPlot.id
            )}
            qrFocusedMode={qrFocusedDrawer}
            onClose={() => {
              setSelectedPlotId(null);
              setQrFocusedDrawer(false);
            }}
            onQuickAction={(kind, batchId) => {
              setSelectedPlotId(null);
              setQuickLogModal({ kind, batchId });
            }}
            onPlantBatchInPlot={(plotId) => {
              setSelectedPlotId(null);
              setEditingBatch(null);
              setNewBatchPlotId(plotId);
            }}
            onEditBatch={(batch) => {
              setSelectedPlotId(null);
              setEditingBatch(batch);
              setNewBatchPlotId(batch.plotId);
            }}
          />
        </Suspense>
      )}

      {/* Quick-Log Modal */}
      {quickLogModal && (
        <Suspense fallback={null}>
          <QuickLogModal
            kind={quickLogModal.kind}
            farmId={activeFarm.id}
            batches={farmBatches}
            plotsById={plotsById}
            initialBatchId={quickLogModal.batchId}
            initialBulkBatchIds={quickLogModal.bulkBatchIds}
            editHarvest={quickLogModal.editHarvest}
            editExpense={quickLogModal.editExpense}
            onClose={() => setQuickLogModal(null)}
          />
        </Suspense>
      )}

      {showNewFarmModal && (
        <Suspense fallback={null}>
          <CreateFarmModal
            editFarm={editingFarm}
            onClose={() => {
              setShowNewFarmModal(false);
              setEditingFarm(null);
            }}
          />
        </Suspense>
      )}

      {newBatchPlotId !== undefined && (
        <Suspense fallback={null}>
          <CreateBatchModal
            farm={activeFarm}
            plots={farmPlots}
            existingBatchesCount={farmBatches.length}
            initialPlotId={newBatchPlotId}
            editBatch={editingBatch}
            onClose={() => {
              setNewBatchPlotId(undefined);
              setEditingBatch(null);
            }}
          />
        </Suspense>
      )}

      {showCrewModal && (
        <Suspense fallback={null}>
          <AddOperatorModal
            activeFarmId={activeFarm.id}
            onClose={() => setShowCrewModal(false)}
          />
        </Suspense>
      )}

      {showSettingsModal && (
        <Suspense fallback={null}>
          <SettingsModal
            initialShowStock={settingsInitialStock}
            onClose={() => {
              setShowSettingsModal(false);
              setSettingsInitialStock(false);
            }}
            onOpenAddCrew={() => setShowCrewModal(true)}
          />
        </Suspense>
      )}

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((toastItem) => (
            <div key={toastItem.id} className={`toast-item ${toastItem.tone}`}>
              <span style={{ flex: 1 }}>{toastItem.text}</span>
              {toastItem.undoAction && (
                <button
                  type="button"
                  className="toast-undo-btn"
                  onClick={() => {
                    toastItem.undoAction?.();
                    dismissToast(toastItem.id);
                  }}
                >
                  {toastItem.undoLabel || `↩ ${t('undoBtn')}`}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toastItem.id)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--ink-secondary)',
                  padding: 2,
                }}
              >
                <X size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <FarmSyncProvider>
      <ExpeditionWorkspace />
    </FarmSyncProvider>
  );
}

export default App;
