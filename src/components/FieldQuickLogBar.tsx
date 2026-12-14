import React from 'react';
import {
  Basket,
  Calculator,
  ChartBar,
  Coins,
  Flask,
  Kanban,
  QrCode,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';

export type QuickLogKind = 'harvest' | 'fertilizer' | 'expense';
export type MainTabKey = 'board' | 'calculator' | 'analytics' | 'qr_crew';

interface FieldQuickLogBarProps {
  activeTab: MainTabKey;
  feedAlertsCount: number;
  onSelectTab: (tab: MainTabKey) => void;
  onOpenQuickLog: (kind: QuickLogKind) => void;
}

export const FieldQuickLogBar: React.FC<FieldQuickLogBarProps> = ({
  activeTab,
  feedAlertsCount,
  onSelectTab,
  onOpenQuickLog,
}) => {
  const { t, roleMode } = useFarmSync();
  const isWorker = roleMode === 'worker';

  return (
    <aside
      className="field-quicklog-dock"
      aria-label="Bottom-Anchored Field Quick-Log and Mobile Navigation"
    >
      {/* Floating One-Handed Quick-Log Pills */}
      <div className={`field-quicklog-inner ${isWorker ? 'worker-dock' : ''}`}>
        <button
          id="quicklog-btn-harvest"
          type="button"
          className="quicklog-action-btn harvest"
          onClick={() => onOpenQuickLog('harvest')}
        >
          <Basket size={18} weight="bold" aria-hidden="true" />
          <span>{t('qlHarvest')}</span>
        </button>

        <button
          id="quicklog-btn-fertilizer"
          type="button"
          className="quicklog-action-btn fertilizer"
          onClick={() => onOpenQuickLog('fertilizer')}
        >
          <Flask size={18} weight="bold" aria-hidden="true" />
          <span>{t('qlFertilizer')}</span>
        </button>

        {!isWorker && (
          <button
            id="quicklog-btn-expense"
            type="button"
            className="quicklog-action-btn expense"
            onClick={() => onOpenQuickLog('expense')}
          >
            <Coins size={18} weight="bold" aria-hidden="true" />
            <span>{t('qlExpense')}</span>
          </button>
        )}
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className={`mobile-bottom-nav ${isWorker ? 'worker-bnav' : ''}`}
        aria-label="Mobile Primary Tabs"
      >
        <button
          type="button"
          className={`mobile-bnav-btn ${activeTab === 'board' ? 'active' : ''}`}
          onClick={() => onSelectTab('board')}
        >
          <Kanban size={20} weight="bold" aria-hidden="true" />
          <span>{t('navBoard')}</span>
        </button>

        <button
          type="button"
          className={`mobile-bnav-btn ${activeTab === 'calculator' ? 'active' : ''}`}
          onClick={() => onSelectTab('calculator')}
        >
          {feedAlertsCount > 0 && (
            <span className="mobile-bnav-badge">{feedAlertsCount}</span>
          )}
          <Calculator size={20} weight="bold" aria-hidden="true" />
          <span>{t('navCalculator')}</span>
        </button>

        {!isWorker && (
          <button
            type="button"
            className={`mobile-bnav-btn ${activeTab === 'analytics' ? 'active' : ''}`}
            onClick={() => onSelectTab('analytics')}
          >
            <ChartBar size={20} weight="bold" aria-hidden="true" />
            <span>{t('navAnalytics')}</span>
          </button>
        )}

        <button
          type="button"
          className={`mobile-bnav-btn ${activeTab === 'qr_crew' ? 'active' : ''}`}
          onClick={() => onSelectTab('qr_crew')}
        >
          <QrCode size={20} weight="bold" aria-hidden="true" />
          <span>{t('navQrCrew')}</span>
        </button>
      </nav>
    </aside>
  );
};
