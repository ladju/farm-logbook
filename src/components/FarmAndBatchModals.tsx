import React, { useState } from 'react';
import { Trash, X } from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type { CropBatch, Farm, FarmPlot, Operator } from '../types/farm';
import { inferCropFamily, todayIsoDate } from '../utils/cropCalculator';

interface CreateFarmModalProps {
  editFarm?: Farm | null;
  onClose: () => void;
}

export const CreateFarmModal: React.FC<CreateFarmModalProps> = ({
  editFarm = null,
  onClose,
}) => {
  const {
    snapshot,
    dispatchMutation,
    setActiveFarmId,
    pushToast,
    language,
    t,
  } = useFarmSync();
  const isId = language === 'id';

  const [name, setName] = useState(editFarm?.name ?? '');
  const [code, setCode] = useState(editFarm?.code ?? 'SHB-04');
  const [sectorType, setSectorType] = useState<Farm['sectorType']>(
    editFarm?.sectorType ?? 'Open Field'
  );
  const [location, setLocation] = useState(
    editFarm?.location ?? 'South Terraced Cove'
  );
  const [gridRows, setGridRows] = useState(editFarm?.gridRows ?? 2);
  const [gridCols, setGridCols] = useState(editFarm?.gridCols ?? 4);
  const [plotPrefix, setPlotPrefix] = useState<Farm['plotPrefix']>(
    editFarm?.plotPrefix ?? 'Plot'
  );
  const [areaHectares, setAreaHectares] = useState(
    editFarm?.areaHectares ?? 1.2
  );
  const [notes, setNotes] = useState(editFarm?.notes ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canDelete = Boolean(editFarm && snapshot.farms.length > 1);

  const handleDeleteFarm = async () => {
    if (!editFarm || !canDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const nextFarm = snapshot.farms.find((f) => f.id !== editFarm.id);
    await dispatchMutation(
      { type: 'DELETE_FARM', farmId: editFarm.id },
      editFarm.id
    );
    if (nextFarm) setActiveFarmId(nextFarm.id);
    pushToast(
      isId
        ? `Kebun ${editFarm.name} telah dihapus`
        : `Deleted farm sector ${editFarm.name}`,
      'coral'
    );
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const nowIso = new Date().toISOString();

    if (editFarm) {
      const updatedFarm: Farm = {
        ...editFarm,
        name: name.trim(),
        code: code.trim().toUpperCase() || editFarm.code,
        sectorType,
        location: location.trim() || editFarm.location,
        plotPrefix,
        areaHectares: Math.max(0.1, Number(areaHectares) || editFarm.areaHectares),
        notes: notes.trim(),
        updatedAt: nowIso,
      };
      await dispatchMutation(
        { type: 'UPDATE_FARM', farm: updatedFarm },
        updatedFarm.id
      );
      pushToast(
        isId
          ? `✓ Kebun ${updatedFarm.name} diperbarui`
          : `✓ Updated ${updatedFarm.name}`,
        'seafoam'
      );
      onClose();
      return;
    }

    const farmId = `farm-${Date.now()}`;
    const safeRows = Math.min(6, Math.max(1, gridRows));
    const safeCols = Math.min(6, Math.max(1, gridCols));

    const newFarm: Farm = {
      id: farmId,
      name: name.trim(),
      code: code.trim().toUpperCase() || 'FRM-01',
      sectorType,
      location: location.trim() || 'Field Sector',
      gridRows: safeRows,
      gridCols: safeCols,
      plotPrefix,
      areaHectares: Math.max(0.1, Number(areaHectares)),
      notes: notes.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const letters = 'ABCDEFGH';
    const generatedPlots: FarmPlot[] = [];
    for (let r = 0; r < safeRows; r++) {
      for (let c = 0; c < safeCols; c++) {
        generatedPlots.push({
          id: `plot-${farmId}-${letters[r]}${c + 1}`,
          farmId,
          code: `${plotPrefix} ${letters[r]}${c + 1}`,
          rowIndex: r,
          colIndex: c,
          sizeSqm: sectorType === 'Greenhouse' ? 30 : 50,
          soilType:
            sectorType === 'Hydroponic Bay'
              ? 'Aerated Nutrient Film'
              : 'Amended Coastal Loam',
          irrigationMode:
            sectorType === 'Greenhouse' ? 'Mist Fertigation' : 'Drip Line',
          moisturePercent: 65,
          healthStatus: 'fallow',
          pestAlert: false,
          pestNote: '',
          activeBatchId: null,
          updatedAt: nowIso,
        });
      }
    }

    await dispatchMutation(
      { type: 'CREATE_FARM', farm: newFarm, plots: generatedPlots },
      farmId
    );
    setActiveFarmId(farmId);
    pushToast(
      isId
        ? `Kebun ${newFarm.name} dibuat (${generatedPlots.length} petak)`
        : `Created ${newFarm.name} with ${generatedPlots.length} ${plotPrefix.toLowerCase()}s`,
      'seafoam'
    );
    onClose();
  };

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-farm-title"
      onClick={onClose}
    >
      <div
        className="parchment-card modal-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2
            id="create-farm-title"
            style={{ margin: 0, fontFamily: 'var(--font-display)' }}
          >
            {editFarm
              ? `${t('editFarmBtn')} · ${editFarm.code}`
              : isId
                ? 'Tambah Kebun / Sektor Baru'
                : 'Commission New Farm Sector'}
          </h2>
          <button type="button" className="btn-compact" onClick={onClose}>
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="nf-name">
                {isId ? 'Nama Kebun' : 'Farm Name'}
              </label>
              <input
                id="nf-name"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  isId
                    ? 'cth: Kebun Cabai Lembang Selatan'
                    : 'e.g., South Lagoon Hydro Bay'
                }
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nf-code">
                {isId ? 'Kode Sektor' : 'Sector Code'}
              </label>
              <input
                id="nf-code"
                className="form-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nf-type">
                {isId ? 'Tipe Lahan' : 'Environment Type'}
              </label>
              <select
                id="nf-type"
                className="form-select"
                value={sectorType}
                onChange={(e) =>
                  setSectorType(e.target.value as Farm['sectorType'])
                }
              >
                <option value="Open Field">
                  {isId ? 'Lahan Terbuka (Open Field)' : 'Open Field'}
                </option>
                <option value="Greenhouse">Greenhouse</option>
                <option value="Orchard">
                  {isId ? 'Kebun Buah (Orchard)' : 'Orchard'}
                </option>
                <option value="Hydroponic Bay">
                  {isId ? 'Hidroponik (Hydroponic Bay)' : 'Hydroponic Bay'}
                </option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nf-prefix">
                {isId ? 'Label Petak' : 'Unit Naming Prefix'}
              </label>
              <select
                id="nf-prefix"
                className="form-select"
                value={plotPrefix}
                onChange={(e) =>
                  setPlotPrefix(e.target.value as Farm['plotPrefix'])
                }
              >
                <option value="Plot">Plot (Plot A1…)</option>
                <option value="Bed">Bed (Bed A1…)</option>
                <option value="Block">Block (Block A1…)</option>
              </select>
            </div>

            {!editFarm && (
              <div className="form-field">
                <label className="form-label" htmlFor="nf-rows">
                  {isId ? 'Baris × Kolom Petak' : 'Grid Rows × Columns'}
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input
                    id="nf-rows"
                    type="number"
                    min={1}
                    max={6}
                    className="form-input"
                    value={gridRows}
                    onChange={(e) => setGridRows(Number(e.target.value))}
                  />
                  <input
                    aria-label="Grid Columns"
                    type="number"
                    min={1}
                    max={6}
                    className="form-input"
                    value={gridCols}
                    onChange={(e) => setGridCols(Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="nf-area">
                {isId ? 'Luas Lahan (Hektar)' : 'Total Area (Hectares)'}
              </label>
              <input
                id="nf-area"
                type="number"
                step="any"
                min="0.1"
                className="form-input"
                value={areaHectares}
                onChange={(e) => setAreaHectares(Number(e.target.value))}
              />
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="nf-location">
                {isId ? 'Lokasi / Iklim Mikro' : 'Location / Microclimate'}
              </label>
              <input
                id="nf-location"
                className="form-input"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="nf-notes">
                {isId ? 'Catatan Kebun' : 'Sector Notes'}
              </label>
              <textarea
                id="nf-notes"
                className="form-textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isId
                    ? 'Sumber air, jenis tanah, catatan naungan…'
                    : 'Water source, soil profile, windbreak notes…'
                }
              />
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: canDelete ? 'space-between' : 'flex-end',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              marginTop: 18,
            }}
          >
            {canDelete && (
              <button
                id="btn-delete-farm"
                type="button"
                className="btn-tactile coral"
                onClick={() => void handleDeleteFarm()}
              >
                <Trash size={16} weight="bold" aria-hidden="true" />
                <span>
                  {confirmDelete
                    ? isId
                      ? 'Konfirmasi Hapus Kebun?'
                      : 'Confirm Delete Farm?'
                    : t('deleteFarmBtn')}
                </span>
              </button>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn-tactile parchment"
                onClick={onClose}
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                id="btn-submit-farm"
                type="submit"
                className="btn-tactile seafoam"
              >
                {editFarm
                  ? isId
                    ? 'Simpan Perubahan Kebun'
                    : 'Save Farm Changes'
                  : isId
                    ? `Buat Kebun (${gridRows * gridCols} ${plotPrefix})`
                    : `Create Farm (${gridRows * gridCols} ${plotPrefix}s)`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CreateBatchModalProps {
  farm: Farm;
  plots: FarmPlot[];
  existingBatchesCount: number;
  initialPlotId?: string | null;
  editBatch?: CropBatch | null;
  onClose: () => void;
}

export const CreateBatchModal: React.FC<CreateBatchModalProps> = ({
  farm,
  plots,
  existingBatchesCount,
  initialPlotId,
  editBatch = null,
  onClose,
}) => {
  const { activeOperator, cropPresets, dispatchMutation, pushToast, language, t } =
    useFarmSync();
  const isId = language === 'id';
  const today = todayIsoDate();

  const fallowFirst = [
    ...plots.filter((p) => !p.activeBatchId),
    ...plots.filter((p) => p.activeBatchId),
  ];

  const defaultPreset = cropPresets[0] ?? {
    cropName: 'Heirloom Tomato',
    variety: 'Crimson Tide',
    baseGrowthDays: 68,
    defaultTargetYieldKg: 45,
    fertilizerType: 'Kelp & Fish Emulsion 4-3-3',
    fertilizerDosage: '1.5 L drench',
    fertilizerIntervalDays: 14,
    seedQuantity: '36 starts',
  };

  const [plotId, setPlotId] = useState<string>(
    editBatch?.plotId || initialPlotId || fallowFirst[0]?.id || ''
  );
  const [cropName, setCropName] = useState(
    editBatch?.cropName ?? defaultPreset.cropName
  );
  const [variety, setVariety] = useState(
    editBatch?.variety ?? defaultPreset.variety
  );
  const [stage, setStage] = useState<CropBatch['stage']>(
    editBatch?.stage ?? 'growing'
  );
  const [plantedDate, setPlantedDate] = useState(
    editBatch?.plantedDate ?? today
  );
  const [baseGrowthDays, setBaseGrowthDays] = useState(
    editBatch?.baseGrowthDays ?? defaultPreset.baseGrowthDays
  );
  const [targetYieldKg, setTargetYieldKg] = useState(
    editBatch?.targetYieldKg ?? defaultPreset.defaultTargetYieldKg
  );
  const [fertilizerType, setFertilizerType] = useState(
    editBatch?.fertilizerType ?? defaultPreset.fertilizerType
  );
  const [fertilizerDosage, setFertilizerDosage] = useState(
    editBatch?.fertilizerDosage ?? defaultPreset.fertilizerDosage
  );
  const [fertilizerIntervalDays, setFertilizerIntervalDays] = useState(
    editBatch?.fertilizerIntervalDays ?? defaultPreset.fertilizerIntervalDays
  );
  const [notes, setNotes] = useState(editBatch?.notes ?? '');

  const chosenPlotObj = plots.find((p) => p.id === plotId);
  const lastHistory = chosenPlotObj?.cropHistory?.[0] ?? null;
  const incomingFamily = inferCropFamily(cropName);
  const hasRotationClash =
    !editBatch &&
    Boolean(lastHistory) &&
    incomingFamily !== 'General' &&
    lastHistory!.family === incomingFamily;

  const selectPreset = (idx: number) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plotId) return;

    if (editBatch) {
      await dispatchMutation(
        {
          type: 'UPDATE_BATCH',
          batchId: editBatch.id,
          plotId,
          cropName: cropName.trim() || editBatch.cropName,
          variety: variety.trim() || editBatch.variety,
          plantedDate,
          baseGrowthDays: Math.max(1, baseGrowthDays),
          targetYieldKg: Math.max(1, targetYieldKg),
          fertilizerType: fertilizerType.trim(),
          fertilizerDosage: fertilizerDosage.trim(),
          fertilizerIntervalDays: Math.max(1, fertilizerIntervalDays),
          notes: notes.trim(),
        },
        farm.id
      );
      pushToast(
        isId
          ? `✓ Batch ${cropName.trim()} diperbarui`
          : `✓ Updated batch ${cropName.trim()}`,
        'seafoam'
      );
      onClose();
      return;
    }

    const nowIso = new Date().toISOString();
    const batchCode = `${farm.code.split('-')[0]}-${101 + existingBatchesCount}`;
    const newBatch: CropBatch = {
      id: `batch-${Date.now()}`,
      farmId: farm.id,
      plotId,
      batchCode,
      cropName: cropName.trim() || 'Field Crop',
      variety: variety.trim() || 'Standard',
      stage,
      plantedDate,
      baseGrowthDays: Math.max(1, baseGrowthDays),
      targetYieldKg: Math.max(1, targetYieldKg),
      seedQuantity: 'Standard bed density',
      fertilizerType: fertilizerType.trim(),
      fertilizerDosage: fertilizerDosage.trim(),
      fertilizerIntervalDays: Math.max(1, fertilizerIntervalDays),
      lastFertilizedDate: null,
      pestAlert: false,
      notes: notes.trim(),
      assignedOperatorId: activeOperator.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await dispatchMutation({ type: 'CREATE_BATCH', batch: newBatch }, farm.id);
    const plotCode = plots.find((p) => p.id === plotId)?.code ?? 'Plot';
    pushToast(
      isId
        ? `${newBatch.cropName} (${newBatch.batchCode}) ditanam di ${plotCode}`
        : `Registered ${newBatch.cropName} (${newBatch.batchCode}) on ${plotCode}`,
      'seafoam'
    );
    onClose();
  };

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-batch-title"
      onClick={onClose}
    >
      <div
        className="parchment-card modal-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2
              id="create-batch-title"
              style={{ margin: 0, fontFamily: 'var(--font-display)' }}
            >
              {editBatch
                ? `${t('editBatchBtn')} · ${editBatch.batchCode}`
                : isId
                  ? `Tanam Batch Baru · ${farm.name}`
                  : `Plant New Crop Batch · ${farm.name}`}
            </h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              {isId
                ? 'Isi cepat dari preset tanaman lokal atau atur jadwal sendiri'
                : 'Quick-fill from botanical presets or customize schedule'}
            </div>
          </div>
          <button type="button" className="btn-compact" onClick={onClose}>
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            marginBottom: 14,
          }}
        >
          {cropPresets.map((p, i) => (
            <button
              key={p.id ?? `${p.cropName}-${p.variety}-${i}`}
              type="button"
              className="btn-compact"
              onClick={() => selectPreset(i)}
            >
              {p.cropName}
            </button>
          ))}
        </div>

        <div id="nb-rot-advisory" style={{ marginBottom: hasRotationClash ? 12 : 0 }}>
          {hasRotationClash && lastHistory && (
            <div className="advisory-box" role="status">
              <strong>⚠️ {t('rotationWarnTitle')}:</strong>{' '}
              {isId
                ? `${chosenPlotObj?.code} sebelumnya ditanami ${lastHistory.cropName} (${lastHistory.family}). Menanam famili ${incomingFamily} lagi dapat meningkatkan risiko penyakit tanah — pertimbangkan rotasi ke Fabaceae / Asteraceae.`
                : `${chosenPlotObj?.code} previously grew ${lastHistory.cropName} (${lastHistory.family}). Replanting ${incomingFamily} back-to-back increases soil-borne disease risk — consider rotating to Fabaceae or Asteraceae.`}
            </div>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="nb-plot">
                {isId ? `Tetapkan ke ${farm.plotPrefix}` : `Assign to ${farm.plotPrefix}`}
              </label>
              <select
                id="nb-plot"
                className="form-select"
                value={plotId}
                onChange={(e) => setPlotId(e.target.value)}
              >
                {fallowFirst.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code}{' '}
                    {p.activeBatchId
                      ? isId
                        ? '(Terisi — Ganti)'
                        : '(Active — Replace)'
                      : isId
                        ? '(Kosong — Siap)'
                        : '(Fallow — Open)'}
                  </option>
                ))}
              </select>
            </div>

            {!editBatch && (
              <div className="form-field">
                <label className="form-label" htmlFor="nb-stage">
                  {isId ? 'Tahap Awal' : 'Initial Stage'}
                </label>
                <select
                  id="nb-stage"
                  className="form-select"
                  value={stage}
                  onChange={(e) => setStage(e.target.value as CropBatch['stage'])}
                >
                  <option value="to_plant">{t('stage_to_plant')}</option>
                  <option value="growing">{t('stage_growing')}</option>
                  <option value="fertilizing_due">{t('stage_fertilizing_due')}</option>
                  <option value="ready_to_harvest">{t('stage_ready_to_harvest')}</option>
                </select>
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="nb-crop">
                {isId ? 'Nama Tanaman' : 'Crop Name'}
              </label>
              <input
                id="nb-crop"
                className="form-input"
                value={cropName}
                onChange={(e) => setCropName(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nb-variety">
                {isId ? 'Varietas' : 'Variety'}
              </label>
              <input
                id="nb-variety"
                className="form-input"
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nb-date">
                {isId ? 'Tanggal Tanam' : 'Planting Date'}
              </label>
              <input
                id="nb-date"
                type="date"
                className="form-input"
                value={plantedDate}
                onChange={(e) => setPlantedDate(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nb-days">
                {isId ? 'Umur Tanam (Hari) & Target kg' : 'Growth Days & Target kg'}
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  id="nb-days"
                  type="number"
                  min={5}
                  className="form-input"
                  value={baseGrowthDays}
                  onChange={(e) => setBaseGrowthDays(Number(e.target.value))}
                />
                <input
                  aria-label="Target Yield kg"
                  type="number"
                  step="any"
                  min={1}
                  className="form-input"
                  value={targetYieldKg}
                  onChange={(e) => setTargetYieldKg(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nb-fert">
                {isId ? 'Formula Pupuk' : 'Fertilizer Formula'}
              </label>
              <input
                id="nb-fert"
                className="form-input"
                value={fertilizerType}
                onChange={(e) => setFertilizerType(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="nb-dosage">
                {isId ? 'Dosis & Siklus (Hari)' : 'Dosage & Cycle (Days)'}
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 84px', gap: 6 }}>
                <input
                  id="nb-dosage"
                  className="form-input"
                  value={fertilizerDosage}
                  onChange={(e) => setFertilizerDosage(e.target.value)}
                />
                <input
                  aria-label="Fertilizer Cycle Days"
                  type="number"
                  min={2}
                  className="form-input"
                  value={fertilizerIntervalDays}
                  onChange={(e) =>
                    setFertilizerIntervalDays(Number(e.target.value))
                  }
                />
              </div>
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="nb-notes">
                {isId ? 'Catatan Tanam' : 'Planting Notes'}
              </label>
              <input
                id="nb-notes"
                className="form-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isId
                    ? 'Lot benih, jarak tanam, catatan ajir…'
                    : 'Seed lot, spacing, trellis notes…'
                }
              />
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 18,
            }}
          >
            <button
              type="button"
              className="btn-tactile parchment"
              onClick={onClose}
            >
              {isId ? 'Batal' : 'Cancel'}
            </button>
            <button id="btn-submit-batch" type="submit" className="btn-tactile seafoam">
              {editBatch
                ? isId
                  ? 'Simpan Perubahan Batch'
                  : 'Save Batch Changes'
                : isId
                  ? 'Simpan Batch Tanaman'
                  : 'Save Crop Batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AddOperatorModalProps {
  activeFarmId: string;
  onClose: () => void;
}

export const AddOperatorModal: React.FC<AddOperatorModalProps> = ({
  activeFarmId,
  onClose,
}) => {
  const { dispatchMutation, setActiveOperatorId, pushToast, language } =
    useFarmSync();
  const isId = language === 'id';
  const [name, setName] = useState('');
  const [role, setRole] = useState(isId ? 'Petugas Lapangan' : 'Field Agronomist');
  const [avatarColor, setAvatarColor] = useState('#2EC4B6');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const initials = name
      .trim()
      .split(/\s+/)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2);

    const op: Operator = {
      id: `op-${Date.now()}`,
      name: name.trim(),
      role: role.trim() || (isId ? 'Tim Lapangan' : 'Field Crew'),
      initials: initials || 'FC',
      avatarColor,
      activeFarmId,
      activePlotId: null,
      lastSeenAt: new Date().toISOString(),
    };

    await dispatchMutation({ type: 'ADD_OPERATOR', operator: op }, activeFarmId);
    setActiveOperatorId(op.id);
    pushToast(
      isId
        ? `${op.name} ditambahkan ke tim lapangan`
        : `Added ${op.name} to field crew roster`,
      'seafoam'
    );
    onClose();
  };

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-crew-title"
      onClick={onClose}
    >
      <div
        className="parchment-card modal-dialog"
        style={{ maxWidth: 440 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2
            id="add-crew-title"
            style={{ margin: 0, fontFamily: 'var(--font-display)' }}
          >
            {isId ? 'Tambah Petugas Lapangan' : 'Add Field Crew Operator'}
          </h2>
          <button type="button" className="btn-compact" onClick={onClose}>
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="op-name">
                {isId ? 'Nama Lengkap' : 'Full Name'}
              </label>
              <input
                id="op-name"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Sammy Du"
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="op-role">
                {isId ? 'Peran / Tugas' : 'Role'}
              </label>
              <input
                id="op-role"
                className="form-input"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="op-color">
                {isId ? 'Warna Lencana' : 'Badge Accent'}
              </label>
              <select
                id="op-color"
                className="form-select"
                value={avatarColor}
                onChange={(e) => setAvatarColor(e.target.value)}
              >
                <option value="#2EC4B6">Seafoam (#2EC4B6)</option>
                <option value="#F4A236">Amber (#F4A236)</option>
                <option value="#FF6B57">Coral (#FF6B57)</option>
                <option value="#4EA8DE">Pelagic Blue</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 18,
            }}
          >
            <button
              type="button"
              className="btn-tactile parchment"
              onClick={onClose}
            >
              {isId ? 'Batal' : 'Cancel'}
            </button>
            <button type="submit" className="btn-tactile seafoam">
              {isId ? 'Tambah Petugas' : 'Add Operator'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
