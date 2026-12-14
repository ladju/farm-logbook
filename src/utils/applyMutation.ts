import type {
  ActivityLogItem,
  CropBatch,
  FarmDatabaseSnapshot,
  FarmPlot,
  SyncMutationEnvelope,
} from '../types/farm.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  inferCropFamily,
  STAGE_LABELS,
  todayIsoDate,
} from './cropCalculator.ts';

function appendPlotHistory(plot: FarmPlot, batch: CropBatch | undefined, endedDate: string): FarmPlot {
  if (!batch) return plot;
  const existing = Array.isArray(plot.cropHistory) ? plot.cropHistory : [];
  const nextEntry = {
    cropName: batch.cropName,
    variety: batch.variety,
    family: inferCropFamily(batch.cropName),
    endedDate,
  };
  return {
    ...plot,
    cropHistory: [nextEntry, ...existing].slice(0, 8),
  };
}

export function applyMutationToSnapshot(
  snapshot: FarmDatabaseSnapshot,
  envelope: SyncMutationEnvelope
): FarmDatabaseSnapshot {
  const next: FarmDatabaseSnapshot = {
    farms: [...snapshot.farms],
    operators: [...snapshot.operators],
    plots: [...snapshot.plots],
    cropBatches: [...snapshot.cropBatches],
    fertilizerLogs: [...snapshot.fertilizerLogs],
    harvestLogs: [...snapshot.harvestLogs],
    expenses: [...snapshot.expenses],
    activityLogs: [...snapshot.activityLogs],
    inventory: [...(snapshot.inventory ?? [])],
    cropPresets: [...(snapshot.cropPresets ?? [])],
    revision: snapshot.revision + 1,
    updatedAt: envelope.createdAt,
  };

  const pushActivity = (
    eventType: ActivityLogItem['eventType'],
    message: string,
    plotCode: string | null = null,
    farmIdOverride?: string
  ) => {
    const item: ActivityLogItem = {
      id: `act-${envelope.id}`,
      farmId: farmIdOverride ?? envelope.farmId,
      operatorId: envelope.operatorId,
      operatorName: envelope.operatorName,
      operatorColor: envelope.operatorColor,
      eventType,
      message,
      plotCode,
      createdAt: envelope.createdAt,
    };
    if (!next.activityLogs.some((a) => a.id === item.id)) {
      next.activityLogs = [item, ...next.activityLogs].slice(0, 120);
    }
  };

  const { payload } = envelope;

  switch (payload.type) {
    case 'CREATE_FARM': {
      if (!next.farms.some((f) => f.id === payload.farm.id)) {
        next.farms.push(payload.farm);
      }
      for (const plot of payload.plots) {
        if (!next.plots.some((p) => p.id === plot.id)) {
          next.plots.push({ ...plot, cropHistory: plot.cropHistory ?? [] });
        }
      }
      pushActivity(
        'farm_created',
        `Commissioned ${payload.farm.name} (${payload.plots.length} ${payload.farm.plotPrefix.toLowerCase()}s)`,
        null,
        payload.farm.id
      );
      break;
    }

    case 'UPDATE_FARM': {
      next.farms = next.farms.map((f) =>
        f.id === payload.farm.id
          ? { ...payload.farm, updatedAt: envelope.createdAt }
          : f
      );
      pushActivity(
        'farm_created',
        `Updated farm sector ${payload.farm.name} (${payload.farm.code})`,
        null,
        payload.farm.id
      );
      break;
    }

    case 'DELETE_FARM': {
      if (next.farms.length <= 1) break;
      const targetId = payload.farmId;
      next.farms = next.farms.filter((f) => f.id !== targetId);
      next.plots = next.plots.filter((p) => p.farmId !== targetId);
      next.cropBatches = next.cropBatches.filter((b) => b.farmId !== targetId);
      next.fertilizerLogs = next.fertilizerLogs.filter((l) => l.farmId !== targetId);
      next.harvestLogs = next.harvestLogs.filter((l) => l.farmId !== targetId);
      next.expenses = next.expenses.filter((e) => e.farmId !== targetId);
      next.activityLogs = next.activityLogs.filter((a) => a.farmId !== targetId);
      next.inventory = (next.inventory ?? []).filter((i) => i.farmId !== targetId);
      const fallbackFarmId = next.farms[0]?.id ?? '';
      next.operators = next.operators.map((op) =>
        op.activeFarmId === targetId
          ? { ...op, activeFarmId: fallbackFarmId, activePlotId: null }
          : op
      );
      break;
    }

    case 'UPDATE_BATCH': {
      const prevBatch = next.cropBatches.find((b) => b.id === payload.batchId);
      if (!prevBatch) break;
      const plotChanged = prevBatch.plotId !== payload.plotId;

      if (plotChanged && prevBatch.stage !== 'harvested') {
        const destPlot = next.plots.find((p) => p.id === payload.plotId);
        const displacedBatchId =
          destPlot?.activeBatchId && destPlot.activeBatchId !== prevBatch.id
            ? destPlot.activeBatchId
            : null;
        const displacedBatch = displacedBatchId
          ? next.cropBatches.find((b) => b.id === displacedBatchId)
          : undefined;
        if (displacedBatchId) {
          next.cropBatches = next.cropBatches.map((b) =>
            b.id === displacedBatchId
              ? { ...b, stage: 'harvested', updatedAt: envelope.createdAt }
              : b
          );
        }
        next.plots = next.plots.map((p) => {
          if (p.id === prevBatch.plotId && p.activeBatchId === prevBatch.id) {
            return {
              ...p,
              activeBatchId: null,
              healthStatus: 'fallow',
              updatedAt: envelope.createdAt,
            };
          }
          if (p.id === payload.plotId) {
            const withHist = displacedBatch
              ? appendPlotHistory(p, displacedBatch, todayIsoDate())
              : p;
            return {
              ...withHist,
              activeBatchId: prevBatch.id,
              healthStatus:
                withHist.healthStatus === 'fallow' ? 'healthy' : withHist.healthStatus,
              updatedAt: envelope.createdAt,
            };
          }
          return p;
        });
      }

      next.cropBatches = next.cropBatches.map((b) =>
        b.id === payload.batchId
          ? {
              ...b,
              plotId: payload.plotId,
              cropName: payload.cropName,
              variety: payload.variety,
              plantedDate: payload.plantedDate,
              baseGrowthDays: payload.baseGrowthDays,
              targetYieldKg: payload.targetYieldKg,
              fertilizerType: payload.fertilizerType,
              fertilizerDosage: payload.fertilizerDosage,
              fertilizerIntervalDays: payload.fertilizerIntervalDays,
              notes: payload.notes,
              updatedAt: envelope.createdAt,
            }
          : b
      );
      const plotCode =
        next.plots.find((p) => p.id === payload.plotId)?.code ?? null;
      pushActivity(
        'batch_created',
        `Updated batch ${prevBatch.batchCode} (${payload.cropName} · ${payload.variety})`,
        plotCode,
        prevBatch.farmId
      );
      break;
    }

    case 'CREATE_BATCH': {
      const { batch } = payload;
      const existingPlot = next.plots.find((p) => p.id === batch.plotId);
      const replacedBatchId =
        existingPlot?.activeBatchId && existingPlot.activeBatchId !== batch.id
          ? existingPlot.activeBatchId
          : null;
      const replacedBatch = replacedBatchId
        ? next.cropBatches.find((b) => b.id === replacedBatchId)
        : undefined;

      if (replacedBatchId) {
        next.cropBatches = next.cropBatches.map((b) =>
          b.id === replacedBatchId
            ? { ...b, stage: 'harvested', updatedAt: envelope.createdAt }
            : b
        );
      }

      const existingIdx = next.cropBatches.findIndex((b) => b.id === batch.id);
      if (existingIdx >= 0) {
        next.cropBatches[existingIdx] = batch;
      } else {
        next.cropBatches = [batch, ...next.cropBatches];
      }
      let plotCode: string | null = null;
      next.plots = next.plots.map((p) => {
        if (p.id === batch.plotId) {
          plotCode = p.code;
          const withHist = replacedBatch
            ? appendPlotHistory(p, replacedBatch, todayIsoDate())
            : p;
          return {
            ...withHist,
            activeBatchId: batch.id,
            healthStatus: withHist.healthStatus === 'fallow' ? 'healthy' : withHist.healthStatus,
            updatedAt: envelope.createdAt,
          };
        }
        return p;
      });
      pushActivity(
        'batch_created',
        `Registered batch ${batch.batchCode} (${batch.cropName} · ${batch.variety})`,
        plotCode,
        batch.farmId
      );
      break;
    }

    case 'MOVE_BATCH_STAGE': {
      let plotCode: string | null = null;
      let targetFarmId = envelope.farmId;
      let cropTitle = 'Batch';
      let targetPlotId: string | null = null;
      let movedBatch: CropBatch | undefined;

      next.cropBatches = next.cropBatches.map((b) => {
        if (b.id === payload.batchId) {
          targetFarmId = b.farmId;
          cropTitle = `${b.cropName} (${b.batchCode})`;
          targetPlotId = b.plotId;
          movedBatch = b;
          return {
            ...b,
            stage: payload.stage,
            updatedAt: envelope.createdAt,
          };
        }
        return b;
      });

      if (targetPlotId) {
        next.plots = next.plots.map((p) => {
          if (p.id === targetPlotId) {
            plotCode = p.code;
            if (payload.stage === 'harvested' && p.activeBatchId === payload.batchId) {
              const withHist = appendPlotHistory(p, movedBatch, todayIsoDate());
              return {
                ...withHist,
                activeBatchId: null,
                healthStatus: 'fallow',
                pestAlert: false,
                pestNote: '',
                updatedAt: envelope.createdAt,
              };
            }
            if (payload.stage !== 'harvested' && p.activeBatchId === null) {
              return {
                ...p,
                activeBatchId: payload.batchId,
                healthStatus: p.healthStatus === 'fallow' ? 'healthy' : p.healthStatus,
                updatedAt: envelope.createdAt,
              };
            }
          }
          return p;
        });
      }

      pushActivity(
        'stage_move',
        `Moved ${cropTitle} to ${STAGE_LABELS[payload.stage]}`,
        plotCode,
        targetFarmId
      );
      break;
    }

    case 'UPDATE_BATCH_SCHEDULE': {
      let plotCode: string | null = null;
      let targetFarmId = envelope.farmId;
      let cropTitle = 'Batch';
      let targetPlotId: string | null = null;

      next.cropBatches = next.cropBatches.map((b) => {
        if (b.id === payload.batchId) {
          targetFarmId = b.farmId;
          targetPlotId = b.plotId;
          cropTitle = `${b.cropName} (${b.batchCode})`;
          return {
            ...b,
            plantedDate: payload.plantedDate,
            baseGrowthDays: payload.baseGrowthDays,
            targetYieldKg: payload.targetYieldKg,
            fertilizerType: payload.fertilizerType,
            fertilizerDosage: payload.fertilizerDosage,
            fertilizerIntervalDays: payload.fertilizerIntervalDays,
            notes: payload.notes,
            updatedAt: envelope.createdAt,
          };
        }
        return b;
      });

      if (targetPlotId) {
        plotCode = next.plots.find((p) => p.id === targetPlotId)?.code ?? null;
      }

      pushActivity(
        'stage_move',
        `Updated growth & fertilizer schedule for ${cropTitle}`,
        plotCode,
        targetFarmId
      );
      break;
    }

    case 'UPDATE_PLOT_STATUS': {
      let plotCode: string | null = null;
      let targetFarmId = envelope.farmId;
      let activeBatchId: string | null = null;

      next.plots = next.plots.map((p) => {
        if (p.id === payload.plotId) {
          plotCode = p.code;
          targetFarmId = p.farmId;
          activeBatchId = p.activeBatchId;
          return {
            ...p,
            moisturePercent: payload.moisturePercent,
            healthStatus: payload.healthStatus,
            pestAlert: payload.pestAlert,
            pestNote: payload.pestNote,
            updatedAt: envelope.createdAt,
          };
        }
        return p;
      });

      if (activeBatchId) {
        next.cropBatches = next.cropBatches.map((b) =>
          b.id === activeBatchId
            ? { ...b, pestAlert: payload.pestAlert, updatedAt: envelope.createdAt }
            : b
        );
      }

      pushActivity(
        'plot_alert',
        `Updated bed health (${payload.healthStatus})`,
        plotCode,
        targetFarmId
      );
      break;
    }

    case 'LOG_FERTILIZER': {
      const { log } = payload;
      if (!next.fertilizerLogs.some((f) => f.id === log.id)) {
        next.fertilizerLogs = [log, ...next.fertilizerLogs];
      }
      next.cropBatches = next.cropBatches.map((b) => {
        if (b.id === log.batchId) {
          const nextStage =
            payload.advanceStageToGrowing && b.stage === 'fertilizing_due'
              ? 'growing'
              : b.stage;
          return {
            ...b,
            lastFertilizedDate: log.appliedDate,
            fertilizerType: log.fertilizerType || b.fertilizerType,
            fertilizerDosage: log.dosage || b.fertilizerDosage,
            stage: nextStage,
            updatedAt: envelope.createdAt,
          };
        }
        return b;
      });
      if (payload.stockItemId && payload.stockQtyUsed && payload.stockQtyUsed > 0) {
        next.inventory = (next.inventory ?? []).map((item) =>
          item.id === payload.stockItemId
            ? {
                ...item,
                qty: Number(Math.max(0, item.qty - payload.stockQtyUsed!).toFixed(2)),
              }
            : item
        );
      }
      if (
        payload.autoLogCostExpense &&
        !next.expenses.some((e) => e.id === payload.autoLogCostExpense!.id)
      ) {
        next.expenses = [payload.autoLogCostExpense, ...next.expenses];
      }
      const plotCode = next.plots.find((p) => p.id === log.plotId)?.code ?? null;
      pushActivity(
        'fertilizer',
        `Applied ${log.fertilizerType} (${log.dosage})`,
        plotCode,
        log.farmId
      );
      break;
    }

    case 'LOG_HARVEST': {
      const { log } = payload;
      if (!next.harvestLogs.some((h) => h.id === log.id)) {
        next.harvestLogs = [log, ...next.harvestLogs];
      }
      if (payload.markBatchHarvested) {
        const harvestedBatch = next.cropBatches.find((b) => b.id === log.batchId);
        next.cropBatches = next.cropBatches.map((b) =>
          b.id === log.batchId
            ? { ...b, stage: 'harvested', updatedAt: envelope.createdAt }
            : b
        );
        next.plots = next.plots.map((p) => {
          if (p.id === log.plotId && p.activeBatchId === log.batchId) {
            const withHist = appendPlotHistory(p, harvestedBatch, log.harvestDate);
            return {
              ...withHist,
              activeBatchId: null,
              healthStatus: 'fallow',
              pestAlert: false,
              pestNote: '',
              updatedAt: envelope.createdAt,
            };
          }
          return p;
        });
      }
      const plotCode = next.plots.find((p) => p.id === log.plotId)?.code ?? null;
      pushActivity(
        'harvest',
        `Logged ${log.weightKg.toFixed(1)} kg ${log.cropName} (${log.qualityGrade})`,
        plotCode,
        log.farmId
      );
      break;
    }

    case 'UPDATE_HARVEST': {
      next.harvestLogs = next.harvestLogs.map((h) =>
        h.id === payload.log.id ? payload.log : h
      );
      const plotCode = next.plots.find((p) => p.id === payload.log.plotId)?.code ?? null;
      pushActivity(
        'harvest',
        `Updated harvest log: ${payload.log.weightKg.toFixed(1)} kg ${payload.log.cropName}`,
        plotCode,
        payload.log.farmId
      );
      break;
    }

    case 'DELETE_HARVEST': {
      const removed = next.harvestLogs.find((h) => h.id === payload.logId);
      next.harvestLogs = next.harvestLogs.filter((h) => h.id !== payload.logId);
      if (removed) {
        pushActivity(
          'harvest',
          `Removed harvest log (${removed.weightKg.toFixed(1)} kg ${removed.cropName})`,
          next.plots.find((p) => p.id === removed.plotId)?.code ?? null,
          removed.farmId
        );
      }
      break;
    }

    case 'MARK_HARVEST_PAID': {
      const target = next.harvestLogs.find((h) => h.id === payload.logId);
      next.harvestLogs = next.harvestLogs.map((h) =>
        h.id === payload.logId
          ? { ...h, saleStatus: 'paid', amountPaidUsd: h.saleValueUsd }
          : h
      );
      if (target) {
        pushActivity(
          'harvest',
          `Settled credit sale for ${target.cropName} (${target.weightKg.toFixed(1)} kg)`,
          next.plots.find((p) => p.id === target.plotId)?.code ?? null,
          target.farmId
        );
      }
      break;
    }

    case 'RECORD_HARVEST_PAYMENT': {
      const target = next.harvestLogs.find((h) => h.id === payload.logId);
      if (!target || payload.paymentUsd <= 0) break;
      const nextPaid = Math.min(
        target.saleValueUsd,
        Number(((target.amountPaidUsd ?? 0) + payload.paymentUsd).toFixed(2))
      );
      const isSettled = nextPaid >= target.saleValueUsd - 0.005;
      next.harvestLogs = next.harvestLogs.map((h) =>
        h.id === payload.logId
          ? {
              ...h,
              amountPaidUsd: isSettled ? h.saleValueUsd : nextPaid,
              saleStatus: isSettled ? 'paid' : 'credit',
            }
          : h
      );
      pushActivity(
        'harvest',
        isSettled
          ? `Settled credit sale for ${target.cropName} (${target.buyerName || 'Direct'})`
          : `Recorded partial payment ($${payload.paymentUsd.toFixed(2)}) for ${target.cropName}`,
        next.plots.find((p) => p.id === target.plotId)?.code ?? null,
        target.farmId
      );
      break;
    }

    case 'LOG_EXPENSE': {
      const { expense } = payload;
      if (!next.expenses.some((e) => e.id === expense.id)) {
        next.expenses = [expense, ...next.expenses];
      }
      let plotCode: string | null = null;
      if (expense.batchId) {
        const b = next.cropBatches.find((x) => x.id === expense.batchId);
        if (b) {
          plotCode = next.plots.find((p) => p.id === b.plotId)?.code ?? null;
        }
      }
      pushActivity(
        'expense',
        `Recorded $${expense.amountUsd.toFixed(2)} ${EXPENSE_CATEGORY_LABELS[expense.category]} — ${expense.title}`,
        plotCode,
        expense.farmId
      );
      break;
    }

    case 'UPDATE_EXPENSE': {
      next.expenses = next.expenses.map((e) =>
        e.id === payload.expense.id ? payload.expense : e
      );
      pushActivity(
        'expense',
        `Updated expense: ${payload.expense.title} ($${payload.expense.amountUsd.toFixed(2)})`,
        null,
        payload.expense.farmId
      );
      break;
    }

    case 'DELETE_EXPENSE': {
      const removed = next.expenses.find((e) => e.id === payload.expenseId);
      next.expenses = next.expenses.filter((e) => e.id !== payload.expenseId);
      if (removed) {
        pushActivity(
          'expense',
          `Removed expense: ${removed.title}`,
          null,
          removed.farmId
        );
      }
      break;
    }

    case 'UPSERT_INVENTORY': {
      const list = next.inventory ?? [];
      const idx = list.findIndex((i) => i.id === payload.item.id);
      if (idx >= 0) {
        list[idx] = payload.item;
        next.inventory = [...list];
      } else {
        next.inventory = [payload.item, ...list];
      }
      pushActivity(
        'fertilizer',
        `Updated warehouse stock: ${payload.item.name} (${payload.item.qty} ${payload.item.unit})`,
        null,
        payload.item.farmId
      );
      break;
    }

    case 'ADJUST_INVENTORY': {
      next.inventory = (next.inventory ?? []).map((item) =>
        item.id === payload.itemId
          ? {
              ...item,
              qty: Number(Math.max(0, item.qty + payload.delta).toFixed(2)),
            }
          : item
      );
      break;
    }

    case 'DELETE_INVENTORY': {
      next.inventory = (next.inventory ?? []).filter(
        (item) => item.id !== payload.itemId
      );
      break;
    }

    case 'UPSERT_CROP_PRESET': {
      const presetWithId = {
        ...payload.preset,
        id: payload.preset.id || `preset-${Date.now()}`,
      };
      const list = next.cropPresets ?? [];
      const idx = list.findIndex((p) => p.id === presetWithId.id);
      if (idx >= 0) {
        list[idx] = presetWithId;
        next.cropPresets = [...list];
      } else {
        next.cropPresets = [presetWithId, ...list];
      }
      break;
    }

    case 'DELETE_CROP_PRESET': {
      next.cropPresets = (next.cropPresets ?? []).filter(
        (p) => p.id !== payload.presetId
      );
      break;
    }

    case 'RESTORE_SNAPSHOT': {
      const restored = payload.snapshot;
      return {
        farms: [...(restored.farms ?? [])],
        operators: [...(restored.operators ?? [])],
        plots: (restored.plots ?? []).map((p) => ({
          ...p,
          cropHistory: Array.isArray(p.cropHistory) ? p.cropHistory : [],
        })),
        cropBatches: [...(restored.cropBatches ?? [])],
        fertilizerLogs: [...(restored.fertilizerLogs ?? [])],
        harvestLogs: [...(restored.harvestLogs ?? [])],
        expenses: [...(restored.expenses ?? [])],
        activityLogs: [...(restored.activityLogs ?? [])],
        inventory: [...(restored.inventory ?? [])],
        cropPresets: [...(restored.cropPresets ?? [])],
        revision: snapshot.revision + 1,
        updatedAt: envelope.createdAt,
      };
    }

    case 'ADD_OPERATOR': {
      if (!next.operators.some((o) => o.id === payload.operator.id)) {
        next.operators.push(payload.operator);
      }
      break;
    }

    case 'UPDATE_PRESENCE': {
      next.operators = next.operators.map((op) =>
        op.id === payload.operatorId
          ? {
              ...op,
              activeFarmId: payload.activeFarmId,
              activePlotId: payload.activePlotId,
              lastSeenAt: envelope.createdAt,
            }
          : op
      );
      break;
    }
  }

  return next;
}
