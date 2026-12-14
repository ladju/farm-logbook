import React from 'react';
import {
  Compass,
  GearSix,
  Plus,
  UsersThree,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';

interface TopExpeditionBarProps {
  onOpenNewFarm: () => void;
  onOpenSettings: () => void;
}

export const TopExpeditionBar: React.FC<TopExpeditionBarProps> = ({
  onOpenNewFarm,
  onOpenSettings,
}) => {
  const {
    snapshot,
    t,
    activeFarmId,
    setActiveFarmId,
    activeOperator,
    simulatedOffline,
    simulateCrewFieldUpdate,
  } = useFarmSync();

  return (
    <header className="top-header">
      <div className="top-header-inner">
        <div className="brand-cluster">
          <div className="brand-emblem" aria-hidden="true">
            <Compass size={24} weight="duotone" />
          </div>
          <div>
            <h1 className="brand-title">{t('appTitle')}</h1>
            <div className="brand-subtitle">{t('appSubtitle')}</div>
          </div>
        </div>

        {/* Compact Mobile Farm Dropdown + Desktop Farm Pills */}
        <div className="mobile-farm-picker">
          <select
            aria-label="Select Active Farm"
            className="mobile-farm-select"
            value={activeFarmId}
            onChange={(e) => {
              if (e.target.value === '__new__') {
                onOpenNewFarm();
              } else {
                setActiveFarmId(e.target.value);
              }
            }}
          >
            {snapshot.farms.map((farm) => (
              <option key={farm.id} value={farm.id}>
                {farm.name} ({farm.code})
              </option>
            ))}
            <option value="__new__">+ {t('newFarm')}…</option>
          </select>
        </div>

        <nav className="farm-switcher-bar desktop-only-flex" aria-label="Farm Sector Switcher">
          {snapshot.farms.map((farm) => {
            const isActive = farm.id === activeFarmId;
            return (
              <button
                key={farm.id}
                id={`switch-farm-${farm.id}`}
                type="button"
                className={`farm-pill ${isActive ? 'active' : ''}`}
                aria-pressed={isActive}
                onClick={() => setActiveFarmId(farm.id)}
              >
                <span>{farm.name}</span>
                <span className="farm-pill-code">{farm.code}</span>
              </button>
            );
          })}
          <button
            id="btn-open-new-farm"
            type="button"
            className="btn-ocean-ghost"
            onClick={onOpenNewFarm}
          >
            <Plus size={16} weight="bold" aria-hidden="true" />
            <span>{t('newFarm')}</span>
          </button>
        </nav>

        <div className="telemetry-cluster">
          <button
            id="btn-simulate-crew-pulse"
            type="button"
            className="btn-ocean-ghost desktop-only-flex"
            onClick={() => void simulateCrewFieldUpdate()}
          >
            <UsersThree size={17} weight="duotone" aria-hidden="true" />
            <span>{t('crewPulse')}</span>
          </button>

          <button
            id="btn-open-settings"
            type="button"
            className="sync-pill"
            onClick={onOpenSettings}
            aria-label={t('settings')}
            style={{ position: 'relative' }}
          >
            <span
              className="operator-avatar"
              style={{
                backgroundColor: activeOperator.avatarColor,
                width: 24,
                height: 24,
                fontSize: '0.68rem',
              }}
              aria-hidden="true"
            >
              {activeOperator.initials}
            </span>
            <GearSix size={16} weight="bold" aria-hidden="true" />
            {simulatedOffline && (
              <span
                className="sync-dot amber"
                aria-hidden="true"
                style={{ width: 8, height: 8 }}
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
