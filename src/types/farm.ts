export type CropStage =
  | 'to_plant'
  | 'growing'
  | 'fertilizing_due'
  | 'ready_to_harvest'
  | 'harvested';

export type PlotHealthStatus =
  | 'thriving'
  | 'healthy'
  | 'attention'
  | 'critical'
  | 'fallow';

export type QualityGrade = 'Grade A' | 'Grade B' | 'Grade C';

export type HarvestUnitType = 'kg' | 'crate' | 'sack' | 'bunch';

export type HarvestSaleStatus = 'paid' | 'credit' | 'stock' | 'loss';

export type AppRoleMode = 'owner' | 'worker';

export type ExpenseCategory =
  | 'seeds'
  | 'fertilizers'
  | 'pesticides'
  | 'tools'
  | 'labor'
  | 'utilities';

export type GridColorMode = 'lifecycle' | 'health' | 'progress';

export interface PlotCropHistoryItem {
  cropName: string;
  variety: string;
  family: string;
  endedDate: string;
}

export interface InventoryItem {
  id: string;
  farmId: string;
  name: string;
  category: ExpenseCategory;
  qty: number;
  unit: string;
  unitCostUsd: number;
  lowAt: number;
}

export interface Farm {
  id: string;
  name: string;
  code: string;
  sectorType: 'Open Field' | 'Greenhouse' | 'Orchard' | 'Hydroponic Bay';
  location: string;
  gridRows: number;
  gridCols: number;
  plotPrefix: 'Plot' | 'Bed' | 'Block';
  areaHectares: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Operator {
  id: string;
  name: string;
  role: string;
  initials: string;
  avatarColor: string;
  activeFarmId: string;
  activePlotId: string | null;
  lastSeenAt: string;
}

export interface FarmPlot {
  id: string;
  farmId: string;
  code: string;
  rowIndex: number;
  colIndex: number;
  sizeSqm: number;
  soilType: string;
  irrigationMode: string;
  moisturePercent: number;
  healthStatus: PlotHealthStatus;
  pestAlert: boolean;
  pestNote: string;
  activeBatchId: string | null;
  cropHistory?: PlotCropHistoryItem[];
  updatedAt: string;
}

export interface CropBatch {
  id: string;
  farmId: string;
  plotId: string;
  batchCode: string;
  cropName: string;
  variety: string;
  stage: CropStage;
  plantedDate: string; // YYYY-MM-DD
  baseGrowthDays: number;
  targetYieldKg: number;
  seedQuantity: string;
  fertilizerType: string;
  fertilizerDosage: string;
  fertilizerIntervalDays: number;
  lastFertilizedDate: string | null; // YYYY-MM-DD
  pestAlert: boolean;
  notes: string;
  assignedOperatorId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FertilizerLog {
  id: string;
  farmId: string;
  plotId: string;
  batchId: string;
  fertilizerType: string;
  dosage: string;
  appliedDate: string; // YYYY-MM-DD
  operatorId: string;
  operatorName: string;
  photoDataUrl: string | null;
  notes: string;
  createdAt: string;
}

export interface HarvestLog {
  id: string;
  farmId: string;
  plotId: string;
  batchId: string;
  cropName: string;
  variety: string;
  harvestDate: string; // YYYY-MM-DD
  weightKg: number;
  unitType?: HarvestUnitType;
  unitQty?: number;
  kgPerUnit?: number;
  qualityGrade: QualityGrade;
  saleStatus?: HarvestSaleStatus;
  saleValueUsd: number;
  amountPaidUsd?: number;
  creditDueDate?: string | null; // YYYY-MM-DD
  buyerName: string;
  operatorId: string;
  operatorName: string;
  photoDataUrl: string | null;
  notes: string;
  createdAt: string;
}

export interface ExpenseEntry {
  id: string;
  farmId: string;
  batchId: string | null;
  category: ExpenseCategory;
  title: string;
  amountUsd: number;
  incurredDate: string; // YYYY-MM-DD
  vendor: string;
  operatorId: string;
  operatorName: string;
  photoDataUrl: string | null;
  notes: string;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  farmId: string;
  operatorId: string;
  operatorName: string;
  operatorColor: string;
  eventType:
    | 'harvest'
    | 'fertilizer'
    | 'expense'
    | 'stage_move'
    | 'batch_created'
    | 'farm_created'
    | 'plot_alert';
  message: string;
  plotCode: string | null;
  createdAt: string;
}

export interface FarmDatabaseSnapshot {
  farms: Farm[];
  operators: Operator[];
  plots: FarmPlot[];
  cropBatches: CropBatch[];
  fertilizerLogs: FertilizerLog[];
  harvestLogs: HarvestLog[];
  expenses: ExpenseEntry[];
  activityLogs: ActivityLogItem[];
  inventory?: InventoryItem[];
  cropPresets?: CropPreset[];
  revision: number;
  updatedAt: string;
}

export type SyncMutationPayload =
  | {
      type: 'CREATE_FARM';
      farm: Farm;
      plots: FarmPlot[];
    }
  | {
      type: 'UPDATE_FARM';
      farm: Farm;
    }
  | {
      type: 'DELETE_FARM';
      farmId: string;
    }
  | {
      type: 'CREATE_BATCH';
      batch: CropBatch;
    }
  | {
      type: 'UPDATE_BATCH';
      batchId: string;
      plotId: string;
      cropName: string;
      variety: string;
      plantedDate: string;
      baseGrowthDays: number;
      targetYieldKg: number;
      fertilizerType: string;
      fertilizerDosage: string;
      fertilizerIntervalDays: number;
      notes: string;
    }
  | {
      type: 'MOVE_BATCH_STAGE';
      batchId: string;
      stage: CropStage;
    }
  | {
      type: 'UPDATE_BATCH_SCHEDULE';
      batchId: string;
      plantedDate: string;
      baseGrowthDays: number;
      targetYieldKg: number;
      fertilizerType: string;
      fertilizerDosage: string;
      fertilizerIntervalDays: number;
      notes: string;
    }
  | {
      type: 'UPDATE_PLOT_STATUS';
      plotId: string;
      moisturePercent: number;
      healthStatus: PlotHealthStatus;
      pestAlert: boolean;
      pestNote: string;
    }
  | {
      type: 'LOG_FERTILIZER';
      log: FertilizerLog;
      advanceStageToGrowing?: boolean;
      stockItemId?: string;
      stockQtyUsed?: number;
      autoLogCostExpense?: ExpenseEntry | null;
    }
  | {
      type: 'LOG_HARVEST';
      log: HarvestLog;
      markBatchHarvested?: boolean;
    }
  | {
      type: 'UPDATE_HARVEST';
      log: HarvestLog;
    }
  | {
      type: 'DELETE_HARVEST';
      logId: string;
    }
  | {
      type: 'MARK_HARVEST_PAID';
      logId: string;
    }
  | {
      type: 'RECORD_HARVEST_PAYMENT';
      logId: string;
      paymentUsd: number;
    }
  | {
      type: 'LOG_EXPENSE';
      expense: ExpenseEntry;
    }
  | {
      type: 'UPDATE_EXPENSE';
      expense: ExpenseEntry;
    }
  | {
      type: 'DELETE_EXPENSE';
      expenseId: string;
    }
  | {
      type: 'UPSERT_INVENTORY';
      item: InventoryItem;
    }
  | {
      type: 'ADJUST_INVENTORY';
      itemId: string;
      delta: number;
    }
  | {
      type: 'DELETE_INVENTORY';
      itemId: string;
    }
  | {
      type: 'UPSERT_CROP_PRESET';
      preset: CropPreset;
    }
  | {
      type: 'DELETE_CROP_PRESET';
      presetId: string;
    }
  | {
      type: 'RESTORE_SNAPSHOT';
      snapshot: FarmDatabaseSnapshot;
    }
  | {
      type: 'ADD_OPERATOR';
      operator: Operator;
    }
  | {
      type: 'UPDATE_PRESENCE';
      operatorId: string;
      activeFarmId: string;
      activePlotId: string | null;
    };

export interface SyncMutationEnvelope {
  id: string;
  clientId: string;
  operatorId: string;
  operatorName: string;
  operatorColor: string;
  farmId: string;
  createdAt: string;
  payload: SyncMutationPayload;
}

export interface CropPreset {
  id?: string;
  cropName: string;
  variety: string;
  baseGrowthDays: number;
  defaultTargetYieldKg: number;
  fertilizerType: string;
  fertilizerDosage: string;
  fertilizerIntervalDays: number;
  seedQuantity: string;
}
