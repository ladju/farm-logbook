import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Microphone, Trash, X } from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import { displayUnitToUsd, usdToDisplayUnit } from '../i18n/translations';
import type {
  CropBatch,
  ExpenseCategory,
  ExpenseEntry,
  FarmPlot,
  HarvestLog,
  HarvestSaleStatus,
  HarvestUnitType,
  QualityGrade,
} from '../types/farm';
import {
  addDaysIso,
  computeBatchMetrics,
  EXPENSE_CATEGORY_LABELS,
  HARVEST_UNIT_DEFAULTS,
  todayIsoDate,
} from '../utils/cropCalculator';
import type { QuickLogKind } from './FieldQuickLogBar';

interface QuickLogModalProps {
  kind: QuickLogKind;
  farmId: string;
  batches: CropBatch[];
  plotsById: Map<string, FarmPlot>;
  initialBatchId?: string | null;
  initialBulkBatchIds?: string[];
  editHarvest?: HarvestLog | null;
  editExpense?: ExpenseEntry | null;
  onClose: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function readCompressedImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 540;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  kind,
  farmId,
  batches,
  plotsById,
  initialBatchId,
  initialBulkBatchIds,
  editHarvest = null,
  editExpense = null,
  onClose,
}) => {
  const {
    snapshot,
    backendMode,
    language,
    currency,
    roleMode,
    simulatedOffline,
    t,
    formatMoney,
    activeOperator,
    dispatchMutation,
    pushToast,
  } = useFarmSync();
  const isId = language === 'id';
  const isWorker = roleMode === 'worker';
  const currSym = currency === 'IDR' ? 'Rp' : '$';
  const today = todayIsoDate();

  const activeBatches = useMemo(
    () => batches.filter((b) => b.stage !== 'harvested'),
    [batches]
  );
  const selectableBatches = activeBatches.length > 0 ? activeBatches : batches;
  const farmInventory = useMemo(
    () =>
      (snapshot.inventory ?? []).filter(
        (item) => item.farmId === farmId || !item.farmId
      ),
    [snapshot.inventory, farmId]
  );

  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    editHarvest?.batchId || initialBatchId || selectableBatches[0]?.id || ''
  );
  const selectedBatch = batches.find((b) => b.id === selectedBatchId);

  // Bulk Multi-Plot Fertilize selection
  const [bulkBatchIds, setBulkBatchIds] = useState<string[]>(() => {
    if (kind !== 'fertilizer') return [];
    if (initialBulkBatchIds && initialBulkBatchIds.length > 0) {
      return initialBulkBatchIds;
    }
    const fallback = initialBatchId || selectableBatches[0]?.id;
    return fallback ? [fallback] : [];
  });

  // Harvest fields
  const [harvestDate, setHarvestDate] = useState<string>(
    editHarvest?.harvestDate ?? today
  );
  const [unitType, setUnitType] = useState<HarvestUnitType>(
    editHarvest?.unitType ?? 'kg'
  );
  const [unitQty, setUnitQty] = useState<number>(
    editHarvest?.unitQty ?? editHarvest?.weightKg ?? 12.5
  );
  const [kgPerUnit, setKgPerUnit] = useState<number>(
    editHarvest?.kgPerUnit ?? 1
  );
  const [weightKg, setWeightKg] = useState<number>(
    editHarvest?.weightKg ?? 12.5
  );
  const [qualityGrade, setQualityGrade] = useState<QualityGrade>(
    editHarvest?.qualityGrade ?? 'Grade A'
  );
  const [saleStatus, setSaleStatus] = useState<HarvestSaleStatus>(
    editHarvest?.saleStatus ?? 'paid'
  );
  const [creditDueDate, setCreditDueDate] = useState<string>(
    editHarvest?.creditDueDate ?? addDaysIso(editHarvest?.harvestDate ?? today, 7)
  );
  const [saleValueUsd, setSaleValueUsd] = useState<number>(
    editHarvest?.saleValueUsd ?? 75.0
  );
  const [buyerName, setBuyerName] = useState<string>(
    editHarvest?.buyerName ?? 'Bancho Harbor Kitchen'
  );
  const [markBatchHarvested, setMarkBatchHarvested] = useState<boolean>(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState<boolean>(false);

  // Fertilizer + Enter-Once Stock fields
  const [appliedDate, setAppliedDate] = useState<string>(today);
  const [fertilizerType, setFertilizerType] = useState<string>(
    selectedBatch?.fertilizerType ?? 'Kelp & Fish Emulsion 4-3-3'
  );
  const [dosage, setDosage] = useState<string>(
    selectedBatch?.fertilizerDosage ?? '1.5 L drench'
  );
  const [stockItemId, setStockItemId] = useState<string>('');
  const [stockQtyUsed, setStockQtyUsed] = useState<number>(1.5);
  const [autoLogCost, setAutoLogCost] = useState<boolean>(true);

  // Expense fields
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>(
    editExpense?.category ?? 'fertilizers'
  );
  const [expenseBatchId, setExpenseBatchId] = useState<string>(
    editExpense?.batchId ?? initialBatchId ?? ''
  );
  const [expenseTitle, setExpenseTitle] = useState<string>(
    editExpense?.title ?? ''
  );
  const [amountUsd, setAmountUsd] = useState<number>(
    editExpense?.amountUsd ?? 45.0
  );
  const [incurredDate, setIncurredDate] = useState<string>(
    editExpense?.incurredDate ?? today
  );
  const [vendor, setVendor] = useState<string>(
    editExpense?.vendor ?? 'Tidewater Bio-Ag'
  );

  // Shared attachment, notes & voice
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    editHarvest?.photoDataUrl ?? editExpense?.photoDataUrl ?? null
  );
  const [notes, setNotes] = useState<string>(
    editHarvest?.notes ?? editExpense?.notes ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);

  // Duplicate Harvest Detection (< 10 minutes on same batch)
  const [mountNow] = useState<number>(() => Date.now());
  const hasRecentDuplicateHarvest = useMemo(() => {
    if (kind !== 'harvest' || editHarvest || !selectedBatchId) return false;
    return snapshot.harvestLogs.some((h) => {
      if (h.batchId !== selectedBatchId) return false;
      const ts = Date.parse(h.createdAt);
      return Number.isFinite(ts) && mountNow - ts >= 0 && mountNow - ts < 600_000;
    });
  }, [kind, editHarvest, selectedBatchId, snapshot.harvestLogs, mountNow]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (speechRef.current) {
        try {
          speechRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [onClose]);

  const handleSelectUnit = (nextUnit: HarvestUnitType) => {
    setUnitType(nextUnit);
    const defKg = HARVEST_UNIT_DEFAULTS[nextUnit].kg;
    setKgPerUnit(defKg);
    const nextQty = nextUnit === 'kg' ? weightKg : Math.max(1, Math.round(weightKg / defKg));
    setUnitQty(nextQty);
    const nextWeight = Number((nextQty * defKg).toFixed(1));
    setWeightKg(nextWeight);
    if (saleStatus === 'paid' || saleStatus === 'credit') {
      setSaleValueUsd(Number((nextWeight * 6.0).toFixed(2)));
    }
  };

  const handleUnitMathChange = (nextQty: number, nextKpu: number) => {
    setUnitQty(nextQty);
    setKgPerUnit(nextKpu);
    const nextW = Number((Math.max(0, nextQty) * Math.max(0.1, nextKpu)).toFixed(1));
    setWeightKg(nextW);
    if (saleStatus === 'paid' || saleStatus === 'credit') {
      setSaleValueUsd(Number((nextW * 6.0).toFixed(2)));
    }
  };

  const toggleBulkBatch = (batchId: string) => {
    setBulkBatchIds((prev) =>
      prev.includes(batchId)
        ? prev.filter((id) => id !== batchId)
        : [...prev, batchId]
    );
  };

  const selectAllDueBatches = () => {
    const dueIds = activeBatches
      .filter((b) => computeBatchMetrics(b, today).isFertilizerDue)
      .map((b) => b.id);
    if (dueIds.length > 0) {
      setBulkBatchIds(dueIds);
      const first = activeBatches.find((b) => b.id === dueIds[0]);
      if (first) {
        setSelectedBatchId(first.id);
        setFertilizerType(first.fertilizerType);
        setDosage(first.fertilizerDosage);
      }
    } else if (selectableBatches[0]) {
      setBulkBatchIds([selectableBatches[0].id]);
    }
  };

  const handleVoiceToggle = () => {
    if (isRecordingVoice && speechRef.current) {
      speechRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      pushToast(
        isId
          ? '🎙️ Input suara tidak didukung browser ini — silakan ketik catatan.'
          : '🎙️ Voice input unsupported in this browser — type notes instead.',
        'amber'
      );
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = isId ? 'id-ID' : 'en-US';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setNotes((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setIsRecordingVoice(false);
    rec.onerror = () => setIsRecordingVoice(false);
    speechRef.current = rec;
    setIsRecordingVoice(true);
    rec.start();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readCompressedImageDataUrl(file);
      if (
        backendMode === 'server' &&
        !simulatedOffline &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        try {
          const res = await fetch('/api/uploads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl }),
          });
          if (res.ok) {
            const payload = (await res.json()) as { url?: string };
            if (payload.url) {
              setPhotoDataUrl(payload.url);
              return;
            }
          }
        } catch {
          // Offline or server unavailable — keep compressed data URL locally
        }
      }
      setPhotoDataUrl(dataUrl);
    } catch {
      setErrorMsg(
        isId ? 'Gagal membaca lampiran foto' : 'Unable to read image attachment'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (kind === 'harvest') {
      if (!selectedBatch) {
        setErrorMsg(
          isId
            ? 'Pilih atau tanam batch tanaman terlebih dahulu.'
            : 'Please plant or select a crop batch first.'
        );
        return;
      }
      if (weightKg <= 0) {
        setErrorMsg(
          isId
            ? 'Berat panen harus lebih dari 0 kg.'
            : 'Harvest weight must be greater than 0 kg.'
        );
        return;
      }
      if (hasRecentDuplicateHarvest && !confirmDuplicate) {
        setErrorMsg(
          isId
            ? 'Centang konfirmasi panen ganda di atas sebelum menyimpan.'
            : 'Please check the duplicate harvest confirmation box before saving.'
        );
        return;
      }

      const effectiveSaleUsd =
        saleStatus === 'stock' || saleStatus === 'loss'
          ? 0
          : Math.max(0, Number(saleValueUsd) || 0);
      const effectivePaidUsd =
        saleStatus === 'paid'
          ? effectiveSaleUsd
          : saleStatus === 'credit'
            ? Math.min(effectiveSaleUsd, Math.max(0, Number(editHarvest?.amountPaidUsd ?? 0)))
            : 0;
      const effectiveDueDate = saleStatus === 'credit' ? creditDueDate || null : null;

      if (editHarvest) {
        await dispatchMutation(
          {
            type: 'UPDATE_HARVEST',
            log: {
              ...editHarvest,
              plotId: selectedBatch.plotId,
              batchId: selectedBatch.id,
              cropName: selectedBatch.cropName,
              variety: selectedBatch.variety,
              harvestDate,
              weightKg: Number(weightKg),
              unitType,
              unitQty: unitType === 'kg' ? Number(weightKg) : Number(unitQty),
              kgPerUnit: unitType === 'kg' ? 1 : Number(kgPerUnit),
              qualityGrade,
              saleStatus,
              saleValueUsd: effectiveSaleUsd,
              amountPaidUsd: effectivePaidUsd,
              creditDueDate: effectiveDueDate,
              buyerName: buyerName.trim(),
              photoDataUrl,
              notes: notes.trim(),
            },
          },
          farmId
        );
        pushToast(
          isId
            ? `✓ Panen diperbarui (${weightKg.toFixed(1)} kg)`
            : `✓ Harvest updated (${weightKg.toFixed(1)} kg)`,
          'seafoam'
        );
        onClose();
        return;
      }

      await dispatchMutation(
        {
          type: 'LOG_HARVEST',
          log: {
            id: `hlog-${Date.now()}`,
            farmId,
            plotId: selectedBatch.plotId,
            batchId: selectedBatch.id,
            cropName: selectedBatch.cropName,
            variety: selectedBatch.variety,
            harvestDate,
            weightKg: Number(weightKg),
            unitType,
            unitQty: unitType === 'kg' ? Number(weightKg) : Number(unitQty),
            kgPerUnit: unitType === 'kg' ? 1 : Number(kgPerUnit),
            qualityGrade,
            saleStatus,
            saleValueUsd: effectiveSaleUsd,
            amountPaidUsd: effectivePaidUsd,
            creditDueDate: effectiveDueDate,
            buyerName: buyerName.trim(),
            operatorId: activeOperator.id,
            operatorName: activeOperator.name,
            photoDataUrl,
            notes: notes.trim(),
            createdAt: new Date().toISOString(),
          },
          markBatchHarvested,
        },
        farmId
      );
      pushToast(
        isId
          ? `Tercatat ${weightKg.toFixed(1)} kg ${selectedBatch.cropName} (${qualityGrade})`
          : `Logged ${weightKg.toFixed(1)} kg ${selectedBatch.cropName} (${qualityGrade})`,
        'seafoam'
      );
      onClose();
      return;
    }

    if (kind === 'fertilizer') {
      const targetIds =
        bulkBatchIds.length > 0
          ? bulkBatchIds
          : selectedBatch
            ? [selectedBatch.id]
            : [];
      const targetBatches = targetIds
        .map((id) => batches.find((b) => b.id === id))
        .filter((b): b is CropBatch => Boolean(b));

      if (targetBatches.length === 0) {
        setErrorMsg(
          isId
            ? 'Pilih minimal satu petak / batch aktif.'
            : 'Please select at least one active crop batch.'
        );
        return;
      }

      const chosenStock = stockItemId
        ? farmInventory.find((i) => i.id === stockItemId)
        : undefined;
      const safeStockQty = chosenStock ? Math.max(0, Number(stockQtyUsed) || 0) : 0;
      const nowBase = Date.now();

      for (let i = 0; i < targetBatches.length; i += 1) {
        const b = targetBatches[i];
        const isFirst = i === 0;
        const autoExpense: ExpenseEntry | null =
          isFirst && chosenStock && safeStockQty > 0 && autoLogCost && !isWorker
            ? {
                id: `exp-stock-${nowBase}`,
                farmId,
                batchId: targetBatches.length === 1 ? b.id : null,
                category: chosenStock.category,
                title: `${chosenStock.name} (${safeStockQty} ${chosenStock.unit})`,
                amountUsd: Number(
                  (safeStockQty * chosenStock.unitCostUsd).toFixed(2)
                ),
                incurredDate: appliedDate,
                vendor: isId ? 'Gudang Stok Kebun' : 'Farm Stock Warehouse',
                operatorId: activeOperator.id,
                operatorName: activeOperator.name,
                photoDataUrl: null,
                notes: isId
                  ? `Otomatis dari pemupukan ${targetBatches.length} petak`
                  : `Auto-logged from fertilizing ${targetBatches.length} plot(s)`,
                createdAt: new Date(nowBase + i).toISOString(),
              }
            : null;

        await dispatchMutation(
          {
            type: 'LOG_FERTILIZER',
            log: {
              id: `flog-${nowBase}-${i}`,
              farmId,
              plotId: b.plotId,
              batchId: b.id,
              fertilizerType: fertilizerType.trim() || b.fertilizerType,
              dosage: dosage.trim() || b.fertilizerDosage,
              appliedDate,
              operatorId: activeOperator.id,
              operatorName: activeOperator.name,
              photoDataUrl: isFirst ? photoDataUrl : null,
              notes: notes.trim(),
              createdAt: new Date(nowBase + i).toISOString(),
            },
            advanceStageToGrowing: true,
            stockItemId: isFirst && chosenStock ? chosenStock.id : undefined,
            stockQtyUsed: isFirst && chosenStock ? safeStockQty : undefined,
            autoLogCostExpense: autoExpense,
          },
          farmId
        );
      }

      pushToast(
        isId
          ? `Pemupukan dicatat untuk ${targetBatches.length} petak${
              chosenStock ? ` · Stok -${safeStockQty} ${chosenStock.unit}` : ''
            }`
          : `Fertilizer logged for ${targetBatches.length} plot(s)${
              chosenStock ? ` · Stock -${safeStockQty} ${chosenStock.unit}` : ''
            }`,
        'amber'
      );
      onClose();
      return;
    }

    // Expense (Create or Edit)
    if (!expenseTitle.trim() || amountUsd <= 0) {
      setErrorMsg(
        isId
          ? `Masukkan nama pengeluaran dan jumlah lebih dari ${currSym}0.`
          : `Please enter an item description and an amount greater than ${currSym}0.`
      );
      return;
    }

    if (editExpense) {
      await dispatchMutation(
        {
          type: 'UPDATE_EXPENSE',
          expense: {
            ...editExpense,
            batchId: expenseBatchId || null,
            category: expenseCategory,
            title: expenseTitle.trim(),
            amountUsd: Number(amountUsd),
            incurredDate,
            vendor: vendor.trim(),
            photoDataUrl,
            notes: notes.trim(),
          },
        },
        farmId
      );
      pushToast(
        isId
          ? `✓ Pengeluaran diperbarui: ${formatMoney(amountUsd)}`
          : `✓ Expense updated: ${formatMoney(amountUsd)}`,
        'coral'
      );
      onClose();
      return;
    }

    await dispatchMutation(
      {
        type: 'LOG_EXPENSE',
        expense: {
          id: `exp-${Date.now()}`,
          farmId,
          batchId: expenseBatchId || null,
          category: expenseCategory,
          title: expenseTitle.trim(),
          amountUsd: Number(amountUsd),
          incurredDate,
          vendor: vendor.trim(),
          operatorId: activeOperator.id,
          operatorName: activeOperator.name,
          photoDataUrl,
          notes: notes.trim(),
          createdAt: new Date().toISOString(),
        },
      },
      farmId
    );
    pushToast(
      isId
        ? `Tercatat ${formatMoney(amountUsd)} — ${t(`cat_${expenseCategory}`)}`
        : `Logged ${formatMoney(amountUsd)} ${t(`cat_${expenseCategory}`)}`,
      'coral'
    );
    onClose();
  };

  const modalTitle =
    kind === 'harvest'
      ? editHarvest
        ? isId
          ? 'Edit Catatan Panen'
          : 'Edit Harvest Record'
        : isId
          ? 'Catat Hasil Panen & Penjualan'
          : 'Field Quick-Log · Record Harvest'
      : kind === 'fertilizer'
        ? isId
          ? 'Catat Pemupukan Lapangan (1 / Banyak Petak)'
          : 'Field Quick-Log · Apply Fertilizer (Single / Bulk)'
        : editExpense
          ? isId
            ? 'Edit Catatan Modal / Biaya'
            : 'Edit Operating Expense'
          : isId
            ? 'Catat Pengeluaran Modal & Biaya'
            : 'Field Quick-Log · Operating Expense';

  const chosenStockObj = stockItemId
    ? farmInventory.find((i) => i.id === stockItemId)
    : undefined;

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quicklog-modal-title"
      onClick={onClose}
    >
      <div
        className="parchment-card modal-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2
              id="quicklog-modal-title"
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '1.2rem',
              }}
            >
              {modalTitle}
            </h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              {isId ? 'Petugas:' : 'Logging as'}{' '}
              <strong>{activeOperator.name}</strong> ·{' '}
              {isId
                ? 'Tersimpan offline & sinkron otomatis'
                : 'Saves offline & syncs automatically'}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close quick-log modal"
            className="btn-compact"
            onClick={onClose}
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              marginBottom: 14,
              borderRadius: 8,
              background: 'var(--badge-coral-bg)',
              color: 'var(--badge-coral-ink)',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-grid">
            {/* Target Batch Selector for Harvest */}
            {kind === 'harvest' && (
              <div className="form-field full">
                <label className="form-label" htmlFor="ql-batch-select">
                  {isId ? 'Petak & Batch Tanaman' : 'Target Plot & Crop Batch'}
                </label>
                <select
                  id="ql-batch-select"
                  className="form-select"
                  value={selectedBatchId}
                  onChange={(e) => {
                    setSelectedBatchId(e.target.value);
                    setConfirmDuplicate(false);
                  }}
                  required
                >
                  {selectableBatches.map((b) => {
                    const plot = plotsById.get(b.plotId);
                    return (
                      <option key={b.id} value={b.id}>
                        {plot?.code ?? 'Plot'} · {b.cropName} ({b.variety}) [
                        {b.batchCode}]
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Bulk Multi-Plot Selector for Fertilizer */}
            {kind === 'fertilizer' && (
              <div className="form-field full">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  <label className="form-label" style={{ margin: 0 }}>
                    {t('bulkTargetLabel')} ({bulkBatchIds.length})
                  </label>
                  <button
                    id="btn-select-due-plots"
                    type="button"
                    className="btn-compact"
                    onClick={selectAllDueBatches}
                  >
                    ⚡ {t('bulkSelectDue')}
                  </button>
                </div>
                <div className="bulk-chip-grid">
                  {selectableBatches.map((b) => {
                    const plot = plotsById.get(b.plotId);
                    const isSel = bulkBatchIds.includes(b.id);
                    const due = computeBatchMetrics(b, today).isFertilizerDue;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`bulk-chip ${isSel ? 'selected' : ''}`}
                        onClick={() => toggleBulkBatch(b.id)}
                      >
                        <span>
                          {isSel ? '✓ ' : ''}
                          {plot?.code ?? 'Plot'} · {b.cropName}
                        </span>
                        {due && (
                          <span
                            style={{
                              fontSize: '0.65rem',
                              fontWeight: 800,
                              color: '#9E1F10',
                            }}
                          >
                            ●
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* HARVEST FORM FIELDS */}
            {kind === 'harvest' && (
              <>
                {hasRecentDuplicateHarvest && (
                  <div
                    id="dup-harvest-alert"
                    className="form-field full advisory-box coral"
                    role="alert"
                  >
                    <strong>⚠️ {t('dupWarningTitle')}:</strong>{' '}
                    {t('dupWarningDesc')}
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 8,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="ql-confirm-dup"
                        type="checkbox"
                        checked={confirmDuplicate}
                        onChange={(e) => setConfirmDuplicate(e.target.checked)}
                      />
                      <span>{t('dupConfirmCheck')}</span>
                    </label>
                  </div>
                )}

                {/* Field Harvest Units */}
                <div className="form-field full">
                  <label className="form-label">{t('harvestUnitLabel')}</label>
                  <div className="bulk-chip-grid">
                    {(Object.keys(HARVEST_UNIT_DEFAULTS) as HarvestUnitType[]).map(
                      (u) => {
                        const meta = HARVEST_UNIT_DEFAULTS[u];
                        const label = isId ? meta.labelId : meta.labelEn;
                        return (
                          <button
                            key={u}
                            id={`ql-unit-${u}`}
                            type="button"
                            className={`bulk-chip ${unitType === u ? 'seafoam-sel' : ''}`}
                            onClick={() => handleSelectUnit(u)}
                          >
                            {label}
                            {u !== 'kg' ? ` (${meta.kg} kg)` : ''}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {unitType !== 'kg' && (
                  <>
                    <div className="form-field">
                      <label className="form-label" htmlFor="ql-unit-qty">
                        {isId
                          ? `Jumlah ${HARVEST_UNIT_DEFAULTS[unitType].labelId}`
                          : `Number of ${HARVEST_UNIT_DEFAULTS[unitType].labelEn}s`}
                      </label>
                      <input
                        id="ql-unit-qty"
                        type="number"
                        step="any"
                        min="0.1"
                        className="form-input"
                        value={unitQty}
                        onChange={(e) =>
                          handleUnitMathChange(Number(e.target.value), kgPerUnit)
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="ql-kg-per-unit">
                        {isId ? 'Berat per Satuan (kg)' : 'Weight per Unit (kg)'}
                      </label>
                      <input
                        id="ql-kg-per-unit"
                        type="number"
                        step="any"
                        min="0.1"
                        className="form-input"
                        value={kgPerUnit}
                        onChange={(e) =>
                          handleUnitMathChange(unitQty, Number(e.target.value))
                        }
                      />
                    </div>
                  </>
                )}

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-harvest-weight">
                    {isId ? 'Berat Panen (kg)' : 'Weight Harvested (kg)'}
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="ql-harvest-weight"
                      type="number"
                      step="any"
                      min="0.1"
                      className="form-input"
                      style={{ flex: 1 }}
                      value={weightKg}
                      onChange={(e) => {
                        const w = Number(e.target.value);
                        setWeightKg(w);
                        if (unitType === 'kg') setUnitQty(w);
                        if (saleStatus === 'paid' || saleStatus === 'credit') {
                          setSaleValueUsd(Number((w * 6.0).toFixed(2)));
                        }
                      }}
                      required
                    />
                    <button
                      type="button"
                      className="btn-compact"
                      onClick={() => {
                        const nextW = Number((weightKg + 5).toFixed(1));
                        setWeightKg(nextW);
                        if (unitType === 'kg') setUnitQty(nextW);
                        if (saleStatus === 'paid' || saleStatus === 'credit') {
                          setSaleValueUsd(Number((nextW * 6.0).toFixed(2)));
                        }
                      }}
                    >
                      +5kg
                    </button>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-harvest-grade">
                    {isId ? 'Kualitas / Grade' : 'Quality Grade'}
                  </label>
                  <select
                    id="ql-harvest-grade"
                    className="form-select"
                    value={qualityGrade}
                    onChange={(e) =>
                      setQualityGrade(e.target.value as QualityGrade)
                    }
                  >
                    <option value="Grade A">
                      {isId ? 'Grade A — Super / Premium' : 'Grade A — Prime Bistro'}
                    </option>
                    <option value="Grade B">
                      {isId ? 'Grade B — Standar Pasar' : 'Grade B — Standard'}
                    </option>
                    <option value="Grade C">
                      {isId ? 'Grade C — Olahan' : 'Grade C — Processing'}
                    </option>
                  </select>
                </div>

                {/* Sale / Disposition Status */}
                <div className="form-field full">
                  <label className="form-label">{t('saleStatusLabel')}</label>
                  <div className="bulk-chip-grid">
                    {(
                      [
                        { key: 'paid', label: t('statusPaid') },
                        { key: 'credit', label: t('statusCredit') },
                        { key: 'stock', label: t('statusStock') },
                        { key: 'loss', label: t('statusLoss') },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.key}
                        id={`ql-status-${st.key}`}
                        type="button"
                        className={`bulk-chip ${
                          saleStatus === st.key ? 'selected' : ''
                        }`}
                        onClick={() => setSaleStatus(st.key)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!isWorker && (saleStatus === 'paid' || saleStatus === 'credit') && (
                  <div className="form-field">
                    <label className="form-label" htmlFor="ql-sale-value">
                      {isId
                        ? `Nilai Penjualan (${currSym})`
                        : `Estimated Sale Value (${currSym})`}
                    </label>
                    <input
                      id="ql-sale-value"
                      type="number"
                      step="any"
                      min="0"
                      className="form-input"
                      value={usdToDisplayUnit(saleValueUsd, currency)}
                      onChange={(e) =>
                        setSaleValueUsd(
                          displayUnitToUsd(Number(e.target.value) || 0, currency)
                        )
                      }
                    />
                  </div>
                )}

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-harvest-date">
                    {isId ? 'Tanggal Panen' : 'Harvest Date'}
                  </label>
                  <input
                    id="ql-harvest-date"
                    type="date"
                    className="form-input"
                    value={harvestDate}
                    onChange={(e) => setHarvestDate(e.target.value)}
                    required
                  />
                </div>

                {saleStatus === 'credit' && (
                  <div className="form-field">
                    <label className="form-label" htmlFor="ql-credit-due-date">
                      {t('dueDateLabel')}
                    </label>
                    <input
                      id="ql-credit-due-date"
                      type="date"
                      className="form-input"
                      value={creditDueDate}
                      onChange={(e) => setCreditDueDate(e.target.value)}
                    />
                  </div>
                )}

                {(saleStatus === 'paid' || saleStatus === 'credit') && (
                  <div className={saleStatus === 'credit' ? 'form-field' : 'form-field full'}>
                    <label className="form-label" htmlFor="ql-buyer">
                      {isId
                        ? 'Pembeli / Tujuan (Opsional)'
                        : 'Destination / Buyer (Optional)'}
                    </label>
                    <input
                      id="ql-buyer"
                      className="form-input"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="e.g., Bancho Harbor Kitchen"
                    />
                  </div>
                )}

                {!editHarvest && (
                  <div className="form-field full">
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600,
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={markBatchHarvested}
                        onChange={(e) => setMarkBatchHarvested(e.target.checked)}
                      />
                      <span>
                        {isId
                          ? 'Panen akhir — kosongkan petak untuk rotasi baru'
                          : 'Final pick — move batch to Harvested & mark plot ready for rotation'}
                      </span>
                    </label>
                  </div>
                )}
              </>
            )}

            {/* FERTILIZER FORM FIELDS */}
            {kind === 'fertilizer' && (
              <>
                <div className="form-field">
                  <label className="form-label" htmlFor="ql-fert-formula">
                    {isId ? 'Jenis Pupuk / Nutrisi' : 'Fertilizer / Nutrient Type'}
                  </label>
                  <input
                    id="ql-fert-formula"
                    className="form-input"
                    value={fertilizerType}
                    onChange={(e) => setFertilizerType(e.target.value)}
                    required
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-fert-dosage">
                    {isId ? 'Dosis Aplikasi' : 'Dosage Applied'}
                  </label>
                  <input
                    id="ql-fert-dosage"
                    className="form-input"
                    value={dosage}
                    onChange={(e) => setDosage(e.target.value)}
                    required
                  />
                </div>

                <div className="form-field full">
                  <label className="form-label" htmlFor="ql-fert-date">
                    {isId ? 'Tanggal Pemupukan' : 'Application Date'}
                  </label>
                  <input
                    id="ql-fert-date"
                    type="date"
                    className="form-input"
                    value={appliedDate}
                    onChange={(e) => setAppliedDate(e.target.value)}
                    required
                  />
                </div>

                {/* Enter-Once Stock Auto-Deduct & Auto-Cost */}
                <div className="form-field">
                  <label className="form-label" htmlFor="ql-stock-item">
                    {t('stockDeductLabel')}
                  </label>
                  <select
                    id="ql-stock-item"
                    className="form-select"
                    value={stockItemId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setStockItemId(nextId);
                      const found = farmInventory.find((i) => i.id === nextId);
                      if (found) setFertilizerType(found.name);
                    }}
                  >
                    <option value="">{t('stockNoDeduct')}</option>
                    {farmInventory.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.qty} {item.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-stock-qty">
                    {isId
                      ? `Jumlah Dipakai (${chosenStockObj?.unit ?? 'unit'})`
                      : `Qty Used (${chosenStockObj?.unit ?? 'unit'})`}
                  </label>
                  <input
                    id="ql-stock-qty"
                    type="number"
                    step="any"
                    min="0"
                    className="form-input"
                    value={stockQtyUsed}
                    onChange={(e) => setStockQtyUsed(Number(e.target.value))}
                    disabled={!stockItemId}
                  />
                </div>

                {stockItemId && !isWorker && (
                  <div className="form-field full">
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600,
                        fontSize: '0.84rem',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="ql-auto-log-cost"
                        type="checkbox"
                        checked={autoLogCost}
                        onChange={(e) => setAutoLogCost(e.target.checked)}
                      />
                      <span>
                        {t('stockAutoCost')} (
                        {chosenStockObj
                          ? formatMoney(
                              Math.max(0, stockQtyUsed) * chosenStockObj.unitCostUsd
                            )
                          : '—'}
                        )
                      </span>
                    </label>
                  </div>
                )}
              </>
            )}

            {/* EXPENSE FORM FIELDS */}
            {kind === 'expense' && (
              <>
                <div className="form-field">
                  <label className="form-label" htmlFor="ql-exp-cat">
                    {isId ? 'Kategori Modal / Biaya' : 'Expense Category'}
                  </label>
                  <select
                    id="ql-exp-cat"
                    className="form-select"
                    value={expenseCategory}
                    onChange={(e) =>
                      setExpenseCategory(e.target.value as ExpenseCategory)
                    }
                  >
                    {(
                      Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`cat_${cat}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-exp-amount">
                    {isId
                      ? `Jumlah Biaya / Modal (${currSym})`
                      : `Amount (${currSym})`}
                  </label>
                  <input
                    id="ql-exp-amount"
                    type="number"
                    step="any"
                    min="0.01"
                    className="form-input"
                    value={usdToDisplayUnit(amountUsd, currency)}
                    onChange={(e) =>
                      setAmountUsd(
                        displayUnitToUsd(Number(e.target.value) || 0, currency)
                      )
                    }
                    required
                  />
                </div>

                <div className="form-field full">
                  <label className="form-label" htmlFor="ql-exp-title">
                    {isId ? 'Nama Pengeluaran / Barang' : 'Purchase / Operating Item'}
                  </label>
                  <input
                    id="ql-exp-title"
                    className="form-input"
                    value={expenseTitle}
                    onChange={(e) => setExpenseTitle(e.target.value)}
                    placeholder={
                      isId
                        ? 'cth: Pupuk Organik Cair 20L / Bibit'
                        : 'e.g., 25 kg Organic Sea-Mineral Compost'
                    }
                    required
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-exp-batch">
                    {isId
                      ? 'Alokasi Modal Ke (Opsional)'
                      : 'Allocate to Crop Batch (Optional)'}
                  </label>
                  <select
                    id="ql-exp-batch"
                    className="form-select"
                    value={expenseBatchId}
                    onChange={(e) => setExpenseBatchId(e.target.value)}
                  >
                    <option value="">
                      {isId
                        ? 'Modal Bersama Kebun (Pro-rata)'
                        : 'Shared Farm Overhead (Pro-rata)'}
                    </option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchCode} · {b.cropName} ({b.variety})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ql-exp-date">
                    {isId ? 'Tanggal & Pemasok' : 'Date & Vendor'}
                  </label>
                  <div
                    style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}
                  >
                    <input
                      id="ql-exp-date"
                      type="date"
                      className="form-input"
                      value={incurredDate}
                      onChange={(e) => setIncurredDate(e.target.value)}
                      required
                    />
                    <input
                      aria-label="Vendor"
                      className="form-input"
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                      placeholder={isId ? 'Pemasok' : 'Vendor'}
                    />
                  </div>
                </div>
              </>
            )}

            {/* Photo Attachment, Voice Input & Field Notes */}
            <div className="form-field full">
              <label className="form-label" htmlFor="ql-notes">
                {isId
                  ? 'Catatan Lapangan, Suara & Foto (Opsional)'
                  : 'Field Observation, Voice Note & Photo (Optional)'}
              </label>
              <div className="notes-voice-row">
                <textarea
                  id="ql-notes"
                  className="form-textarea"
                  style={{ flex: 1 }}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isId
                      ? 'Catatan tambahan lapangan…'
                      : 'Record canopy vigor, Brix reading, or invoice memo…'
                  }
                />
                <button
                  id="btn-voice-note"
                  type="button"
                  className={`voice-btn ${isRecordingVoice ? 'recording' : ''}`}
                  aria-label={isId ? 'Rekam catatan suara' : 'Record voice note'}
                  title={isId ? 'Catatan Suara (Speech-to-Text)' : 'Voice Note (Speech-to-Text)'}
                  onClick={handleVoiceToggle}
                >
                  <Microphone size={20} weight="bold" aria-hidden="true" />
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 8,
                  flexWrap: 'wrap',
                }}
              >
                <label className="btn-compact" style={{ cursor: 'pointer' }}>
                  <Camera size={15} weight="bold" aria-hidden="true" />
                  <span>
                    {isId ? 'Kamera / Unggah Foto' : 'Upload / Camera Photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleFileChange(e)}
                  />
                </label>

                {photoDataUrl && (
                  <button
                    type="button"
                    className="btn-compact"
                    onClick={() => setPhotoDataUrl(null)}
                  >
                    <Trash size={14} weight="bold" aria-hidden="true" />
                    <span>{isId ? 'Hapus Foto' : 'Remove Photo'}</span>
                  </button>
                )}
              </div>

              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Attached field snapshot preview"
                  style={{
                    marginTop: 8,
                    maxHeight: 140,
                    borderRadius: 8,
                    border: '2px solid var(--ink-dark)',
                    objectFit: 'cover',
                  }}
                />
              )}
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
            <button
              id="btn-submit-quicklog"
              type="submit"
              className={`btn-tactile ${
                kind === 'harvest'
                  ? 'seafoam'
                  : kind === 'fertilizer'
                    ? 'amber'
                    : 'coral'
              }`}
            >
              {editHarvest || editExpense
                ? isId
                  ? 'Simpan Perubahan'
                  : 'Save Changes'
                : kind === 'harvest'
                  ? isId
                    ? 'Simpan Panen'
                    : 'Save Harvest Entry'
                  : kind === 'fertilizer'
                    ? isId
                      ? `Simpan Pupuk (${Math.max(1, bulkBatchIds.length)} Petak)`
                      : `Save Fertilizer (${Math.max(1, bulkBatchIds.length)} Plot${
                          bulkBatchIds.length > 1 ? 's' : ''
                        })`
                    : isId
                      ? 'Simpan Modal / Biaya'
                      : 'Save Operating Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
