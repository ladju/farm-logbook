import React, { useState } from 'react';
import {
  DeviceMobile,
  DownloadSimple,
  GearSix,
  Key,
  Lock,
  Package,
  Plant,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import { displayUnitToUsd } from '../i18n/translations';
import type { ExpenseCategory, FarmDatabaseSnapshot } from '../types/farm';
import { todayIsoDate } from '../utils/cropCalculator';
import { usePwaInstall } from '../hooks/usePwaInstall';

interface SettingsModalProps {
  onClose: () => void;
  onOpenAddCrew: () => void;
  initialShowStock?: boolean;
}

type SettingsPanel = 'main' | 'stock' | 'presets';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  onClose,
  onOpenAddCrew,
  initialShowStock = false,
}) => {
  const {
    themeMode,
    setThemeMode,
    language,
    setLanguage,
    currency,
    setCurrency,
    roleMode,
    setRoleMode,
    hasOwnerPin,
    setOwnerPin,
    verifyOwnerPin,
    cropPresets,
    t,
    formatMoney,
    snapshot,
    activeFarmId,
    setActiveFarmId,
    activeOperator,
    setActiveOperatorId,
    simulatedOffline,
    setSimulatedOffline,
    dispatchMutation,
    pushToast,
    resetDemoDatabase,
    clearAllDataToBlank,
  } = useFarmSync();

  const isId = language === 'id';
  const { canPromptInstall, isStandalone, isIos, triggerInstall } = usePwaInstall();
  const [activePanel, setActivePanel] = useState<SettingsPanel>(
    initialShowStock ? 'stock' : 'main'
  );
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Stock Warehouse Form
  const [newStockName, setNewStockName] = useState('');
  const [newStockCat, setNewStockCat] = useState<ExpenseCategory>('fertilizers');
  const [newStockQty, setNewStockQty] = useState('10');
  const [newStockUnit, setNewStockUnit] = useState('kg');
  const [newStockCostDisp, setNewStockCostDisp] = useState(
    currency === 'IDR' ? '45000' : '3'
  );

  // Owner PIN State
  const [pinDraft, setPinDraft] = useState('');
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [unlockPin, setUnlockPin] = useState('');
  const [pinError, setPinError] = useState('');

  // Custom Local Crop Preset Form
  const [presetName, setPresetName] = useState('');
  const [presetVariety, setPresetVariety] = useState('');
  const [presetDays, setPresetDays] = useState('60');
  const [presetTargetKg, setPresetTargetKg] = useState('35');
  const [presetFert, setPresetFert] = useState('NPK 16-16-16 + Kocor Organik');
  const [presetDosage, setPresetDosage] = useState('1.5 L kocor');
  const [presetInterval, setPresetInterval] = useState('10');

  const farmInventory = (snapshot.inventory ?? []).filter(
    (item) => item.farmId === activeFarmId || !item.farmId
  );
  const lowStockCount = farmInventory.filter(
    (i) => Number(i.qty) <= Number(i.lowAt || 0)
  ).length;

  const handleSetOwnerPin = () => {
    const clean = pinDraft.trim();
    if (!/^\d{4}$/.test(clean)) {
      pushToast(
        isId ? 'PIN harus tepat 4 angka (0-9)' : 'PIN must be exactly 4 digits',
        'amber'
      );
      return;
    }
    setOwnerPin(clean);
    setPinDraft('');
    pushToast(
      isId ? '🔒 PIN Pemilik 4 digit aktif' : '🔒 4-digit Owner PIN enabled',
      'seafoam'
    );
  };

  const handleRequestOwnerRole = () => {
    if (roleMode === 'owner') return;
    if (hasOwnerPin) {
      setShowPinPrompt(true);
      setUnlockPin('');
      setPinError('');
      return;
    }
    setRoleMode('owner');
    pushToast(t('roleOwner'), 'seafoam');
  };

  const handleUnlockOwner = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyOwnerPin(unlockPin)) {
      setRoleMode('owner');
      setShowPinPrompt(false);
      setUnlockPin('');
      setPinError('');
      pushToast(`🔓 ${t('roleOwner')}`, 'seafoam');
    } else {
      setPinError(t('pinWrongMsg'));
      pushToast(t('pinWrongMsg'), 'coral');
    }
  };

  const handleAddPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    await dispatchMutation(
      {
        type: 'UPSERT_CROP_PRESET',
        preset: {
          id: `preset-${Date.now()}`,
          cropName: presetName.trim(),
          variety: presetVariety.trim() || 'Lokal Unggul',
          baseGrowthDays: Math.max(7, Number(presetDays) || 60),
          defaultTargetYieldKg: Math.max(1, Number(presetTargetKg) || 30),
          fertilizerType: presetFert.trim() || 'Pupuk Organik Seimbang',
          fertilizerDosage: presetDosage.trim() || '1.5 L kocor',
          fertilizerIntervalDays: Math.max(2, Number(presetInterval) || 10),
          seedQuantity: 'Standard bed density',
        },
      },
      activeFarmId
    );
    pushToast(`🌱 ${presetName.trim()}`, 'seafoam');
    setPresetName('');
    setPresetVariety('');
  };

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStockName.trim()) return;
    const costUsd = displayUnitToUsd(Number(newStockCostDisp) || 0, currency);
    await dispatchMutation(
      {
        type: 'UPSERT_INVENTORY',
        item: {
          id: `inv-${Date.now()}`,
          farmId: activeFarmId,
          name: newStockName.trim(),
          category: newStockCat,
          qty: Math.max(0, Number(newStockQty) || 0),
          unit: newStockUnit.trim() || 'kg',
          unitCostUsd: Number(costUsd.toFixed(2)),
          lowAt: 4,
        },
      },
      activeFarmId
    );
    pushToast(`✓ ${newStockName.trim()}`, 'seafoam');
    setNewStockName('');
    setNewStockQty('10');
  };

  const handleBackupJson = () => {
    const json = JSON.stringify(snapshot, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pelagic-grove-backup-${todayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(
      isId ? '💾 Backup JSON berhasil diunduh' : '💾 JSON backup downloaded',
      'seafoam'
    );
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as FarmDatabaseSnapshot;
        if (!parsed || !Array.isArray(parsed.farms) || parsed.farms.length === 0) {
          throw new Error('invalid');
        }
        void dispatchMutation({ type: 'RESTORE_SNAPSHOT', snapshot: parsed }, parsed.farms[0].id);
        setActiveFarmId(parsed.farms[0].id);
        pushToast(
          isId ? '✓ Data JSON berhasil dipulihkan!' : '✓ JSON backup restored!',
          'seafoam'
        );
        onClose();
      } catch {
        pushToast(
          isId ? '⚠️ File JSON tidak valid' : '⚠️ Invalid JSON backup file',
          'coral'
        );
      }
    };
    reader.readAsText(file);
  };

  const headerTitle =
    activePanel === 'stock'
      ? `📦 ${t('stockSettingTitle')}`
      : activePanel === 'presets'
        ? `🌱 ${t('presetTitle')}`
        : t('settingsTitle');

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="parchment-card modal-dialog"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GearSix size={22} weight="bold" aria-hidden="true" />
            <h2
              id="settings-modal-title"
              style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}
            >
              {headerTitle}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {activePanel !== 'main' && (
              <button
                type="button"
                className="btn-compact"
                onClick={() => setActivePanel('main')}
              >
                ← {t('settings')}
              </button>
            )}
            <button type="button" className="btn-compact" onClick={onClose}>
              <X size={16} weight="bold" aria-hidden="true" />
              <span>{t('close')}</span>
            </button>
          </div>
        </div>

        {activePanel === 'stock' ? (
          <div id="stock-warehouse-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {farmInventory.map((item) => {
                const isLow = Number(item.qty) <= Number(item.lowAt || 0);
                return (
                  <div
                    key={item.id}
                    className="today-row"
                    style={{
                      borderColor: isLow ? 'var(--accent-coral)' : 'var(--border-parchment)',
                    }}
                  >
                    <div>
                      <strong>{item.name}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                        <strong>
                          {item.qty} {item.unit}
                        </strong>{' '}
                        · {formatMoney(item.unitCostUsd)}/{item.unit}{' '}
                        {isLow && (
                          <span className="status-badge coral" style={{ marginLeft: 4 }}>
                            {isId ? 'Menipis' : 'Low'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn-compact btn-stock-restock"
                        onClick={() =>
                          void dispatchMutation(
                            { type: 'ADJUST_INVENTORY', itemId: item.id, delta: 5 },
                            activeFarmId
                          )
                        }
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        className="btn-compact"
                        onClick={() =>
                          void dispatchMutation(
                            { type: 'ADJUST_INVENTORY', itemId: item.id, delta: -1 },
                            activeFarmId
                          )
                        }
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        className="btn-compact"
                        aria-label={`Delete ${item.name}`}
                        onClick={() =>
                          void dispatchMutation(
                            { type: 'DELETE_INVENTORY', itemId: item.id },
                            activeFarmId
                          )
                        }
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              id="add-stock-form"
              onSubmit={(e) => void handleAddStock(e)}
              style={{
                padding: 12,
                borderRadius: 12,
                background: 'var(--bg-parchment-warm)',
                border: '1px solid var(--border-parchment-strong)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: '0.88rem' }}>{t('addStockBtn')}</strong>
              <div className="form-grid">
                <div className="form-field full">
                  <label className="form-label" htmlFor="stock-name">
                    {isId ? 'Nama Pupuk / Benih' : 'Supply Name'}
                  </label>
                  <input
                    id="stock-name"
                    className="form-input"
                    value={newStockName}
                    onChange={(e) => setNewStockName(e.target.value)}
                    placeholder="e.g., NPK Mutiara 16-16-16"
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="stock-qty">
                    {isId ? 'Jumlah Awal' : 'Initial Qty'}
                  </label>
                  <input
                    id="stock-qty"
                    type="number"
                    step="any"
                    min="0"
                    className="form-input"
                    value={newStockQty}
                    onChange={(e) => setNewStockQty(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="stock-unit">
                    {isId ? 'Satuan (L/kg/pkt)' : 'Unit (L/kg/pkt)'}
                  </label>
                  <input
                    id="stock-unit"
                    className="form-input"
                    value={newStockUnit}
                    onChange={(e) => setNewStockUnit(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="stock-cat">
                    {isId ? 'Kategori' : 'Category'}
                  </label>
                  <select
                    id="stock-cat"
                    className="form-select"
                    value={newStockCat}
                    onChange={(e) => setNewStockCat(e.target.value as ExpenseCategory)}
                  >
                    <option value="fertilizers">{t('cat_fertilizers')}</option>
                    <option value="seeds">{t('cat_seeds')}</option>
                    <option value="pesticides">{t('cat_pesticides')}</option>
                    <option value="tools">{t('cat_tools')}</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="stock-cost">
                    {isId ? `Harga / Satuan (${currency === 'IDR' ? 'Rp' : '$'})` : `Unit Cost (${currency === 'IDR' ? 'Rp' : '$'})`}
                  </label>
                  <input
                    id="stock-cost"
                    type="number"
                    step="any"
                    min="0"
                    className="form-input"
                    value={newStockCostDisp}
                    onChange={(e) => setNewStockCostDisp(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="btn-tactile seafoam">
                + {t('addStockBtn')}
              </button>
            </form>
          </div>
        ) : activePanel === 'presets' ? (
          <div id="presets-manager-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
              {cropPresets.map((p, idx) => (
                <div key={p.id ?? `${p.cropName}-${idx}`} className="today-row">
                  <div>
                    <strong>
                      {p.cropName} ({p.variety})
                    </strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
                      {p.baseGrowthDays}d · {p.defaultTargetYieldKg} kg · {p.fertilizerType} (q{p.fertilizerIntervalDays}d)
                    </div>
                  </div>
                  {cropPresets.length > 1 && p.id && (
                    <button
                      type="button"
                      className="btn-compact btn-delete-preset"
                      aria-label={`Delete preset ${p.cropName}`}
                      onClick={() =>
                        void dispatchMutation(
                          { type: 'DELETE_CROP_PRESET', presetId: p.id! },
                          activeFarmId
                        )
                      }
                    >
                      <Trash size={14} weight="bold" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form
              id="add-preset-form"
              onSubmit={(e) => void handleAddPreset(e)}
              style={{
                padding: 12,
                borderRadius: 12,
                background: 'var(--bg-parchment-warm)',
                border: '1px solid var(--border-parchment-strong)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: '0.88rem' }}>{t('addPresetBtn')}</strong>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-name">
                    {isId ? 'Nama Tanaman' : 'Crop Name'}
                  </label>
                  <input
                    id="preset-name"
                    className="form-input"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="cth: Tomat Cherry / Sawi Pakcoy"
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-variety">
                    {isId ? 'Varietas' : 'Variety'}
                  </label>
                  <input
                    id="preset-variety"
                    className="form-input"
                    value={presetVariety}
                    onChange={(e) => setPresetVariety(e.target.value)}
                    placeholder="cth: Servo F1"
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-days">
                    {isId ? 'Umur Panen (Hari)' : 'Growth Days'}
                  </label>
                  <input
                    id="preset-days"
                    type="number"
                    min={7}
                    className="form-input"
                    value={presetDays}
                    onChange={(e) => setPresetDays(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-target">
                    {isId ? 'Target Panen (kg)' : 'Target Yield (kg)'}
                  </label>
                  <input
                    id="preset-target"
                    type="number"
                    step="any"
                    min={1}
                    className="form-input"
                    value={presetTargetKg}
                    onChange={(e) => setPresetTargetKg(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-fert">
                    {isId ? 'Pupuk Utama' : 'Fertilizer Formula'}
                  </label>
                  <input
                    id="preset-fert"
                    className="form-input"
                    value={presetFert}
                    onChange={(e) => setPresetFert(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="preset-interval">
                    {isId ? 'Dosis & Siklus (Hari)' : 'Dosage & Cycle (Days)'}
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 74px', gap: 6 }}>
                    <input
                      className="form-input"
                      value={presetDosage}
                      onChange={(e) => setPresetDosage(e.target.value)}
                    />
                    <input
                      id="preset-interval"
                      type="number"
                      min={2}
                      className="form-input"
                      value={presetInterval}
                      onChange={(e) => setPresetInterval(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <button id="btn-save-preset" type="submit" className="btn-tactile seafoam">
                + {t('addPresetBtn')}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Role Mode Switcher + Owner PIN Unlock */}
            <div className="form-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label" style={{ margin: 0 }}>
                  {t('roleSettingTitle')}
                </label>
                {hasOwnerPin && (
                  <span className="status-badge seafoam">
                    <Lock size={12} weight="bold" aria-hidden="true" />
                    {t('pinActiveBadge')}
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
                <button
                  id="btn-role-owner"
                  type="button"
                  className={`btn-tactile ${roleMode === 'owner' ? 'seafoam' : 'parchment'}`}
                  onClick={handleRequestOwnerRole}
                >
                  👑 {t('roleOwner')}
                </button>
                <button
                  id="btn-role-worker"
                  type="button"
                  className={`btn-tactile ${roleMode === 'worker' ? 'amber' : 'parchment'}`}
                  onClick={() => {
                    setRoleMode('worker');
                    setShowPinPrompt(false);
                    pushToast(t('roleWorker'), 'amber');
                  }}
                >
                  🧑‍🌾 {t('roleWorker')}
                </button>
              </div>

              {showPinPrompt && roleMode === 'worker' && (
                <form
                  id="pin-unlock-box"
                  onSubmit={handleUnlockOwner}
                  style={{
                    marginTop: 10,
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--bg-parchment-warm)',
                    border: '1.5px solid var(--accent-amber)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <label className="form-label" htmlFor="input-unlock-pin" style={{ margin: 0 }}>
                    🔐 {t('pinPromptLabel')}
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="input-unlock-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      className="form-input"
                      style={{ flex: 1, letterSpacing: '0.25em', fontWeight: 700 }}
                      value={unlockPin}
                      onChange={(e) => {
                        setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                        setPinError('');
                      }}
                      placeholder="••••"
                      required
                    />
                    <button
                      id="btn-unlock-owner"
                      type="submit"
                      className="btn-tactile seafoam"
                    >
                      {t('pinUnlockBtn')}
                    </button>
                  </div>
                  {pinError && (
                    <div
                      id="pin-error-msg"
                      role="alert"
                      style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--badge-coral-ink)' }}
                    >
                      {pinError}
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Owner PIN Configuration */}
            {roleMode === 'owner' && (
              <div className="form-field">
                <label className="form-label" htmlFor="input-owner-pin">
                  {t('pinLockTitle')}
                </label>
                {hasOwnerPin ? (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'var(--badge-seafoam-bg)',
                      border: '1px solid var(--accent-seafoam)',
                    }}
                  >
                    <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      🔒 {t('pinActiveBadge')} (••••)
                    </span>
                    <button
                      id="btn-clear-owner-pin"
                      type="button"
                      className="btn-compact"
                      onClick={() => {
                        setOwnerPin('');
                        pushToast(
                          isId ? 'PIN Pemilik dihapus' : 'Owner PIN removed',
                          'amber'
                        );
                      }}
                    >
                      {t('pinClearBtn')}
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="input-owner-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      className="form-input"
                      style={{ flex: 1, letterSpacing: '0.2em' }}
                      value={pinDraft}
                      onChange={(e) =>
                        setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder={isId ? '4 angka (cth: 1234)' : '4 digits (e.g. 1234)'}
                    />
                    <button
                      id="btn-set-owner-pin"
                      type="button"
                      className="btn-tactile parchment"
                      onClick={handleSetOwnerPin}
                    >
                      <Key size={16} weight="bold" aria-hidden="true" />
                      <span>{t('pinSetBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Theme Mode Switcher (Dark Deep Sea vs Light Daylight Field Paper) */}
            <div className="form-field">
              <label className="form-label">{t('themeSetting')}</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn-tactile ${themeMode === 'dark' ? 'seafoam' : 'parchment'}`}
                  onClick={() => setThemeMode('dark')}
                >
                  🌙 {t('darkModeName')}
                </button>
                <button
                  type="button"
                  className={`btn-tactile ${themeMode === 'light' ? 'amber' : 'parchment'}`}
                  onClick={() => setThemeMode('light')}
                >
                  ☀️ {t('lightModeName')}
                </button>
              </div>
            </div>

            {/* Language Switcher */}
            <div className="form-field">
              <label className="form-label">{t('langSetting')}</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn-tactile ${language === 'id' ? 'seafoam' : 'parchment'}`}
                  onClick={() => setLanguage('id')}
                >
                  Bahasa Indonesia (ID)
                </button>
                <button
                  type="button"
                  className={`btn-tactile ${language === 'en' ? 'seafoam' : 'parchment'}`}
                  onClick={() => setLanguage('en')}
                >
                  English (EN)
                </button>
              </div>
            </div>

            {/* Currency Switcher */}
            {roleMode === 'owner' && (
              <div className="form-field">
                <label className="form-label">{t('currencySetting')}</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn-tactile ${currency === 'IDR' ? 'amber' : 'parchment'}`}
                    onClick={() => setCurrency('IDR')}
                  >
                    Rupiah (IDR Rp)
                  </button>
                  <button
                    type="button"
                    className={`btn-tactile ${currency === 'USD' ? 'amber' : 'parchment'}`}
                    onClick={() => setCurrency('USD')}
                  >
                    US Dollar ($ USD)
                  </button>
                </div>
              </div>
            )}

            {/* Input Stock Warehouse & Local Crop Presets Launchers */}
            {roleMode === 'owner' && (
              <div className="form-field">
                <label className="form-label">{t('stockSettingTitle')}</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    id="btn-open-stock-manager"
                    type="button"
                    className="btn-tactile parchment"
                    onClick={() => setActivePanel('stock')}
                  >
                    <Package size={18} weight="bold" aria-hidden="true" />
                    <span>
                      {t('manageStockBtn')} ({farmInventory.length}
                      {lowStockCount > 0 ? ` · ${lowStockCount} Low` : ''})
                    </span>
                  </button>
                  <button
                    id="btn-open-presets-manager"
                    type="button"
                    className="btn-tactile parchment"
                    onClick={() => setActivePanel('presets')}
                  >
                    <Plant size={18} weight="bold" aria-hidden="true" />
                    <span>
                      {t('managePresetsBtn')} ({cropPresets.length})
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* JSON Backup & Restore */}
            {roleMode === 'owner' && (
              <div className="form-field">
                <label className="form-label">{t('backupTitle')}</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    id="btn-backup-json"
                    type="button"
                    className="btn-tactile parchment"
                    onClick={handleBackupJson}
                  >
                    <DownloadSimple size={16} weight="bold" aria-hidden="true" />
                    <span>{t('backupBtn')}</span>
                  </button>
                  <label
                    className="btn-tactile parchment"
                    style={{ cursor: 'pointer', margin: 0 }}
                  >
                    <UploadSimple size={16} weight="bold" aria-hidden="true" />
                    <span>{t('restoreBtn')}</span>
                    <input
                      id="input-restore-json"
                      type="file"
                      accept="application/json,.json"
                      style={{ display: 'none' }}
                      onChange={handleRestoreJson}
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Install App on Phone (PWA) */}
            <div
              id="pwa-install-card"
              className="form-field"
              style={{
                padding: 12,
                borderRadius: 12,
                background: 'var(--bg-parchment-warm)',
                border: '1.5px solid var(--border-parchment-strong)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <label className="form-label" style={{ margin: 0 }}>
                  <DeviceMobile
                    size={15}
                    weight="bold"
                    aria-hidden="true"
                    style={{ verticalAlign: 'text-bottom', marginRight: 5 }}
                  />
                  {isId ? 'Pasang Aplikasi di HP (PWA)' : 'Install App on Phone (PWA)'}
                </label>
                {isStandalone && (
                  <span className="status-badge seafoam">
                    ✓ {isId ? 'Terpasang' : 'Installed'}
                  </span>
                )}
              </div>

              {isStandalone ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                  {isId
                    ? 'Aplikasi sudah berjalan dalam mode layar penuh (terpasang di HP) dan siap dipakai offline.'
                    : 'App is running in standalone installed mode and works offline.'}
                </div>
              ) : canPromptInstall ? (
                <button
                  id="btn-install-pwa"
                  type="button"
                  className="btn-tactile seafoam"
                  style={{ width: '100%' }}
                  onClick={() => {
                    void triggerInstall().then((outcome) => {
                      if (outcome === 'accepted') {
                        pushToast(
                          isId
                            ? '📲 Aplikasi Pelagic Grove dipasang ke layar utama!'
                            : '📲 Pelagic Grove installed to your home screen!',
                          'seafoam'
                        );
                      }
                    });
                  }}
                >
                  <DeviceMobile size={17} weight="bold" aria-hidden="true" />
                  <span>
                    {isId
                      ? 'Pasang ke Layar Utama (1 Ketuk)'
                      : 'Install to Home Screen (1 Tap)'}
                  </span>
                </button>
              ) : (
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  {isIos
                    ? isId
                      ? 'iPhone / iPad (Safari): Ketuk ikon Bagikan (⎋) di bawah → pilih "Tambahkan ke Layar Utama" → ketuk "Tambah".'
                      : 'iPhone / iPad (Safari): Tap Share (⎋) at the bottom → choose "Add to Home Screen" → tap "Add".'
                    : isId
                      ? 'Android (Chrome): Ketuk menu titik tiga (⋮) di kanan atas → pilih "Tambahkan ke layar utama" atau "Instal aplikasi".'
                      : 'Android (Chrome): Tap the top-right menu (⋮) → choose "Install app" or "Add to Home screen".'}
                </div>
              )}
            </div>

            {/* Offline Mode Toggle */}
            <div className="form-field">
              <label className="form-label">{t('offlineSetting')}</label>
              <button
                id="btn-settings-offline-toggle"
                type="button"
                className={`btn-tactile ${simulatedOffline ? 'amber' : 'parchment'}`}
                onClick={() => setSimulatedOffline(!simulatedOffline)}
              >
                {simulatedOffline
                  ? isId
                    ? 'Mode Luring (Offline) AKTIF — Ketuk untuk Online'
                    : 'Field Offline Mode ON — Tap to Reconnect'
                  : isId
                    ? 'Mode Daring (Online) — Ketuk untuk Uji Offline'
                    : 'Online Live Sync — Tap to Test Offline Queue'}
              </button>
            </div>

            {/* Operator Switcher */}
            <div className="form-field">
              <label className="form-label">{t('operatorSetting')}</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {snapshot.operators.map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    className={`btn-compact ${op.id === activeOperator.id ? 'active' : ''}`}
                    style={{
                      minHeight: 44,
                      justifyContent: 'space-between',
                      background:
                        op.id === activeOperator.id
                          ? 'var(--badge-seafoam-bg)'
                          : '#FFF',
                      borderColor:
                        op.id === activeOperator.id
                          ? 'var(--accent-seafoam)'
                          : 'var(--border-parchment-strong)',
                    }}
                    onClick={() => setActiveOperatorId(op.id)}
                  >
                    <span>
                      {op.name} · {op.role}
                    </span>
                    <span className="status-badge ink">{op.initials}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="btn-compact"
                  style={{ minHeight: 42, justifyContent: 'center' }}
                  onClick={() => {
                    onClose();
                    onOpenAddCrew();
                  }}
                >
                  + {isId ? 'Tambah Petugas Baru' : 'Add Field Operator'}
                </button>
              </div>
            </div>

            {/* Reset & Start Fresh */}
            <div
              className="form-field"
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--border-parchment-strong)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <label className="form-label" style={{ margin: 0 }}>
                {isId ? 'Reset & Data Kebun' : 'Reset & Farm Data'}
              </label>
              <button
                id="btn-clear-all-data"
                type="button"
                className="btn-tactile coral"
                style={{ width: '100%' }}
                onClick={async () => {
                  if (!confirmClearAll) {
                    setConfirmClearAll(true);
                    return;
                  }
                  setConfirmClearAll(false);
                  await clearAllDataToBlank();
                  onClose();
                }}
              >
                <Trash size={16} weight="bold" aria-hidden="true" />
                <span>
                  {confirmClearAll
                    ? isId
                      ? 'Ketuk Lagi: Hapus Semua Data & Mulai Kosong?'
                      : 'Tap Again: Clear All Data & Start Blank?'
                    : isId
                      ? 'Hapus Semua Data (Mulai Kosong)'
                      : 'Clear All Data (Start Fresh)'}
                </span>
              </button>
              <button
                id="btn-restore-demo"
                type="button"
                className="btn-compact"
                style={{ minHeight: 42, justifyContent: 'center' }}
                onClick={async () => {
                  setConfirmClearAll(false);
                  await resetDemoDatabase();
                  onClose();
                }}
              >
                {isId
                  ? '↺ Muat Ulang Data Contoh (Demo)'
                  : '↺ Load Demo Sample Data'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
