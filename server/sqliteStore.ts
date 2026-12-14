import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createInitialSeedSnapshot } from '../src/data/seedData.ts';
import type {
  ActivityLogItem,
  CropBatch,
  CropPreset,
  ExpenseEntry,
  Farm,
  FarmDatabaseSnapshot,
  FarmPlot,
  FertilizerLog,
  HarvestLog,
  InventoryItem,
  Operator,
  PlotCropHistoryItem,
  SyncMutationEnvelope,
} from '../src/types/farm.ts';
import { applyMutationToSnapshot } from '../src/utils/applyMutation.ts';

export class FarmSqliteStore {
  private db: DatabaseSync;
  public readonly uploadsDir: string;

  constructor(dbFilePath: string) {
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    this.uploadsDir = path.join(path.dirname(dbFilePath), 'uploads');
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    this.db = new DatabaseSync(dbFilePath);
    this.initSchema();
    this.seedIfEmpty();
  }

  /**
   * Persist binary base64 photo attachments (JPEG/PNG/WebP) to disk under data/uploads/
   * and return a lightweight /uploads/<filename> URL instead of bloating SQLite rows.
   */
  public savePhotoBuffer(buffer: Buffer, ext: string): string {
    const safeExt = /^(jpg|jpeg|png|webp)$/.test(ext.toLowerCase())
      ? ext.toLowerCase().replace('jpeg', 'jpg')
      : 'jpg';
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
    const filename = `photo-${hash}.${safeExt}`;
    const fullPath = path.join(this.uploadsDir, filename);
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, buffer);
    }
    return `/uploads/${filename}`;
  }

  public externalizePhotoDataUrl(dataUrl: string | null): string | null {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return dataUrl;
    try {
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return dataUrl;
      return this.savePhotoBuffer(buf, match[1]);
    } catch {
      return dataUrl;
    }
  }

  private sanitizeEnvelopePhotos(env: SyncMutationEnvelope): SyncMutationEnvelope {
    const p = env.payload;
    if (p.type === 'LOG_HARVEST' || p.type === 'UPDATE_HARVEST') {
      const url = this.externalizePhotoDataUrl(p.log.photoDataUrl);
      if (url !== p.log.photoDataUrl) {
        return { ...env, payload: { ...p, log: { ...p.log, photoDataUrl: url } } };
      }
    } else if (p.type === 'LOG_EXPENSE' || p.type === 'UPDATE_EXPENSE') {
      const url = this.externalizePhotoDataUrl(p.expense.photoDataUrl);
      if (url !== p.expense.photoDataUrl) {
        return { ...env, payload: { ...p, expense: { ...p.expense, photoDataUrl: url } } };
      }
    } else if (p.type === 'LOG_FERTILIZER') {
      const url = this.externalizePhotoDataUrl(p.log.photoDataUrl);
      if (url !== p.log.photoDataUrl) {
        return { ...env, payload: { ...p, log: { ...p.log, photoDataUrl: url } } };
      }
    }
    return env;
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS applied_mutations (
        mutation_id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS farms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        sector_type TEXT NOT NULL,
        location TEXT NOT NULL,
        grid_rows INTEGER NOT NULL,
        grid_cols INTEGER NOT NULL,
        plot_prefix TEXT NOT NULL,
        area_hectares REAL NOT NULL,
        notes TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS operators (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        initials TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        active_farm_id TEXT NOT NULL,
        active_plot_id TEXT,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS farm_plots (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        code TEXT NOT NULL,
        row_index INTEGER NOT NULL,
        col_index INTEGER NOT NULL,
        size_sqm REAL NOT NULL,
        soil_type TEXT NOT NULL,
        irrigation_mode TEXT NOT NULL,
        moisture_percent REAL NOT NULL,
        health_status TEXT NOT NULL,
        pest_alert INTEGER NOT NULL,
        pest_note TEXT NOT NULL,
        active_batch_id TEXT,
        crop_history_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS crop_batches (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        plot_id TEXT NOT NULL,
        batch_code TEXT NOT NULL,
        crop_name TEXT NOT NULL,
        variety TEXT NOT NULL,
        stage TEXT NOT NULL,
        planted_date TEXT NOT NULL,
        base_growth_days INTEGER NOT NULL,
        target_yield_kg REAL NOT NULL,
        seed_quantity TEXT NOT NULL,
        fertilizer_type TEXT NOT NULL,
        fertilizer_dosage TEXT NOT NULL,
        fertilizer_interval_days INTEGER NOT NULL,
        last_fertilized_date TEXT,
        pest_alert INTEGER NOT NULL,
        notes TEXT NOT NULL,
        assigned_operator_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fertilizer_logs (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        plot_id TEXT NOT NULL,
        batch_id TEXT NOT NULL,
        fertilizer_type TEXT NOT NULL,
        dosage TEXT NOT NULL,
        applied_date TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        operator_name TEXT NOT NULL,
        photo_data_url TEXT,
        notes TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS harvest_logs (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        plot_id TEXT NOT NULL,
        batch_id TEXT NOT NULL,
        crop_name TEXT NOT NULL,
        variety TEXT NOT NULL,
        harvest_date TEXT NOT NULL,
        weight_kg REAL NOT NULL,
        unit_type TEXT NOT NULL DEFAULT 'kg',
        unit_qty REAL,
        kg_per_unit REAL,
        quality_grade TEXT NOT NULL,
        sale_status TEXT NOT NULL DEFAULT 'paid',
        sale_value_usd REAL NOT NULL,
        amount_paid_usd REAL NOT NULL DEFAULT 0,
        credit_due_date TEXT,
        buyer_name TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        operator_name TEXT NOT NULL,
        photo_data_url TEXT,
        notes TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        batch_id TEXT,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        incurred_date TEXT NOT NULL,
        vendor TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        operator_name TEXT NOT NULL,
        photo_data_url TEXT,
        notes TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        operator_name TEXT NOT NULL,
        operator_color TEXT NOT NULL,
        event_type TEXT NOT NULL,
        message TEXT NOT NULL,
        plot_code TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_items (
        id TEXT PRIMARY KEY,
        farm_id TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        qty REAL NOT NULL,
        unit TEXT NOT NULL,
        unit_cost_usd REAL NOT NULL,
        low_at REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS crop_presets (
        id TEXT PRIMARY KEY,
        crop_name TEXT NOT NULL,
        variety TEXT NOT NULL,
        base_growth_days INTEGER NOT NULL,
        default_target_yield_kg REAL NOT NULL,
        fertilizer_type TEXT NOT NULL,
        fertilizer_dosage TEXT NOT NULL,
        fertilizer_interval_days INTEGER NOT NULL,
        seed_quantity TEXT NOT NULL
      );
    `);

    this.ensureColumn('farm_plots', 'crop_history_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('harvest_logs', 'unit_type', "TEXT NOT NULL DEFAULT 'kg'");
    this.ensureColumn('harvest_logs', 'unit_qty', 'REAL');
    this.ensureColumn('harvest_logs', 'kg_per_unit', 'REAL');
    this.ensureColumn('harvest_logs', 'sale_status', "TEXT NOT NULL DEFAULT 'paid'");
    this.ensureColumn('harvest_logs', 'amount_paid_usd', 'REAL NOT NULL DEFAULT 0');
    this.ensureColumn('harvest_logs', 'credit_due_date', 'TEXT');
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }

  private seedIfEmpty(): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM farms')
      .get() as { cnt: number };
    if (countRow.cnt === 0) {
      const seed = createInitialSeedSnapshot();
      this.writeSnapshot(seed);
      return;
    }
    const invRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM inventory_items')
      .get() as { cnt: number };
    if (invRow.cnt === 0) {
      const seed = createInitialSeedSnapshot();
      for (const item of seed.inventory ?? []) {
        this.upsertInventoryRow(item);
      }
    }
    const presetRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM crop_presets')
      .get() as { cnt: number };
    if (presetRow.cnt === 0) {
      const seed = createInitialSeedSnapshot();
      for (const p of seed.cropPresets ?? []) {
        this.upsertPresetRow(p);
      }
    }
  }

  public resetToSeed(): FarmDatabaseSnapshot {
    const seed = createInitialSeedSnapshot();
    this.db.exec('DELETE FROM applied_mutations;');
    this.writeSnapshot(seed);
    return seed;
  }

  public getSnapshot(): FarmDatabaseSnapshot {
    const revRow = this.db
      .prepare("SELECT value FROM sync_meta WHERE key = 'revision'")
      .get() as { value: string } | undefined;
    const updRow = this.db
      .prepare("SELECT value FROM sync_meta WHERE key = 'updatedAt'")
      .get() as { value: string } | undefined;

    const farms = (
      this.db
        .prepare('SELECT * FROM farms ORDER BY created_at ASC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): Farm => ({
        id: String(r.id),
        name: String(r.name),
        code: String(r.code),
        sectorType: r.sector_type as Farm['sectorType'],
        location: String(r.location),
        gridRows: Number(r.grid_rows),
        gridCols: Number(r.grid_cols),
        plotPrefix: r.plot_prefix as Farm['plotPrefix'],
        areaHectares: Number(r.area_hectares),
        notes: String(r.notes),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })
    );

    const operators = (
      this.db.prepare('SELECT * FROM operators').all() as Record<string, unknown>[]
    ).map(
      (r): Operator => ({
        id: String(r.id),
        name: String(r.name),
        role: String(r.role),
        initials: String(r.initials),
        avatarColor: String(r.avatar_color),
        activeFarmId: String(r.active_farm_id),
        activePlotId: r.active_plot_id ? String(r.active_plot_id) : null,
        lastSeenAt: String(r.last_seen_at),
      })
    );

    const plots = (
      this.db
        .prepare(
          'SELECT * FROM farm_plots ORDER BY farm_id ASC, row_index ASC, col_index ASC'
        )
        .all() as Record<string, unknown>[]
    ).map(
      (r): FarmPlot => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        code: String(r.code),
        rowIndex: Number(r.row_index),
        colIndex: Number(r.col_index),
        sizeSqm: Number(r.size_sqm),
        soilType: String(r.soil_type),
        irrigationMode: String(r.irrigation_mode),
        moisturePercent: Number(r.moisture_percent),
        healthStatus: r.health_status as FarmPlot['healthStatus'],
        pestAlert: Number(r.pest_alert) === 1,
        pestNote: String(r.pest_note),
        activeBatchId: r.active_batch_id ? String(r.active_batch_id) : null,
        cropHistory: (() => {
          try {
            const parsed = JSON.parse(String(r.crop_history_json || '[]'));
            return Array.isArray(parsed) ? (parsed as PlotCropHistoryItem[]) : [];
          } catch {
            return [];
          }
        })(),
        updatedAt: String(r.updated_at),
      })
    );

    const cropBatches = (
      this.db
        .prepare('SELECT * FROM crop_batches ORDER BY planted_date ASC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): CropBatch => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        plotId: String(r.plot_id),
        batchCode: String(r.batch_code),
        cropName: String(r.crop_name),
        variety: String(r.variety),
        stage: r.stage as CropBatch['stage'],
        plantedDate: String(r.planted_date),
        baseGrowthDays: Number(r.base_growth_days),
        targetYieldKg: Number(r.target_yield_kg),
        seedQuantity: String(r.seed_quantity),
        fertilizerType: String(r.fertilizer_type),
        fertilizerDosage: String(r.fertilizer_dosage),
        fertilizerIntervalDays: Number(r.fertilizer_interval_days),
        lastFertilizedDate: r.last_fertilized_date
          ? String(r.last_fertilized_date)
          : null,
        pestAlert: Number(r.pest_alert) === 1,
        notes: String(r.notes),
        assignedOperatorId: String(r.assigned_operator_id),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })
    );

    const fertilizerLogs = (
      this.db
        .prepare('SELECT * FROM fertilizer_logs ORDER BY applied_date DESC, created_at DESC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): FertilizerLog => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        plotId: String(r.plot_id),
        batchId: String(r.batch_id),
        fertilizerType: String(r.fertilizer_type),
        dosage: String(r.dosage),
        appliedDate: String(r.applied_date),
        operatorId: String(r.operator_id),
        operatorName: String(r.operator_name),
        photoDataUrl: r.photo_data_url ? String(r.photo_data_url) : null,
        notes: String(r.notes),
        createdAt: String(r.created_at),
      })
    );

    const harvestLogs = (
      this.db
        .prepare('SELECT * FROM harvest_logs ORDER BY harvest_date DESC, created_at DESC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): HarvestLog => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        plotId: String(r.plot_id),
        batchId: String(r.batch_id),
        cropName: String(r.crop_name),
        variety: String(r.variety),
        harvestDate: String(r.harvest_date),
        weightKg: Number(r.weight_kg),
        unitType: (r.unit_type ? String(r.unit_type) : 'kg') as HarvestLog['unitType'],
        unitQty: r.unit_qty != null ? Number(r.unit_qty) : Number(r.weight_kg),
        kgPerUnit: r.kg_per_unit != null ? Number(r.kg_per_unit) : 1,
        qualityGrade: r.quality_grade as HarvestLog['qualityGrade'],
        saleStatus: (r.sale_status ? String(r.sale_status) : 'paid') as HarvestLog['saleStatus'],
        saleValueUsd: Number(r.sale_value_usd),
        amountPaidUsd: r.amount_paid_usd != null ? Number(r.amount_paid_usd) : 0,
        creditDueDate: r.credit_due_date ? String(r.credit_due_date) : null,
        buyerName: String(r.buyer_name),
        operatorId: String(r.operator_id),
        operatorName: String(r.operator_name),
        photoDataUrl: r.photo_data_url ? String(r.photo_data_url) : null,
        notes: String(r.notes),
        createdAt: String(r.created_at),
      })
    );

    const expenses = (
      this.db
        .prepare('SELECT * FROM expenses ORDER BY incurred_date DESC, created_at DESC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): ExpenseEntry => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        batchId: r.batch_id ? String(r.batch_id) : null,
        category: r.category as ExpenseEntry['category'],
        title: String(r.title),
        amountUsd: Number(r.amount_usd),
        incurredDate: String(r.incurred_date),
        vendor: String(r.vendor),
        operatorId: String(r.operator_id),
        operatorName: String(r.operator_name),
        photoDataUrl: r.photo_data_url ? String(r.photo_data_url) : null,
        notes: String(r.notes),
        createdAt: String(r.created_at),
      })
    );

    const activityLogs = (
      this.db
        .prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 120')
        .all() as Record<string, unknown>[]
    ).map(
      (r): ActivityLogItem => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        operatorId: String(r.operator_id),
        operatorName: String(r.operator_name),
        operatorColor: String(r.operator_color),
        eventType: r.event_type as ActivityLogItem['eventType'],
        message: String(r.message),
        plotCode: r.plot_code ? String(r.plot_code) : null,
        createdAt: String(r.created_at),
      })
    );

    const inventory = (
      this.db
        .prepare('SELECT * FROM inventory_items ORDER BY id ASC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): InventoryItem => ({
        id: String(r.id),
        farmId: String(r.farm_id),
        name: String(r.name),
        category: r.category as InventoryItem['category'],
        qty: Number(r.qty),
        unit: String(r.unit),
        unitCostUsd: Number(r.unit_cost_usd),
        lowAt: Number(r.low_at),
      })
    );

    const cropPresets = (
      this.db
        .prepare('SELECT * FROM crop_presets ORDER BY rowid ASC')
        .all() as Record<string, unknown>[]
    ).map(
      (r): CropPreset => ({
        id: String(r.id),
        cropName: String(r.crop_name),
        variety: String(r.variety),
        baseGrowthDays: Number(r.base_growth_days),
        defaultTargetYieldKg: Number(r.default_target_yield_kg),
        fertilizerType: String(r.fertilizer_type),
        fertilizerDosage: String(r.fertilizer_dosage),
        fertilizerIntervalDays: Number(r.fertilizer_interval_days),
        seedQuantity: String(r.seed_quantity),
      })
    );

    return {
      farms,
      operators,
      plots,
      cropBatches,
      fertilizerLogs,
      harvestLogs,
      expenses,
      activityLogs,
      inventory,
      cropPresets,
      revision: revRow ? Number(revRow.value) : 1,
      updatedAt: updRow ? updRow.value : new Date().toISOString(),
    };
  }

  public applyMutations(envelopes: SyncMutationEnvelope[]): {
    snapshot: FarmDatabaseSnapshot;
    appliedIds: string[];
  } {
    let current = this.getSnapshot();
    const appliedIds: string[] = [];

    const checkStmt = this.db.prepare(
      'SELECT mutation_id FROM applied_mutations WHERE mutation_id = ?'
    );
    const markStmt = this.db.prepare(
      'INSERT INTO applied_mutations (mutation_id, client_id, operator_id, applied_at) VALUES (?, ?, ?, ?)'
    );

    for (const rawEnv of envelopes) {
      const seen = checkStmt.get(rawEnv.id);
      if (seen) continue;

      const env = this.sanitizeEnvelopePhotos(rawEnv);
      const next = applyMutationToSnapshot(current, env);

      if (env.payload.type === 'RESTORE_SNAPSHOT') {
        this.writeSnapshot(next);
        markStmt.run(env.id, env.clientId, env.operatorId, new Date().toISOString());
      } else {
        this.persistMutationIncremental(current, next, env, markStmt);
      }

      current = next;
      appliedIds.push(env.id);
    }

    return { snapshot: current, appliedIds };
  }

  /**
   * Incremental row-level SQL writes inside a single transaction.
   * Only inserts, updates, or deletes the specific rows affected by the mutation.
   */
  private persistMutationIncremental(
    prev: FarmDatabaseSnapshot,
    next: FarmDatabaseSnapshot,
    env: SyncMutationEnvelope,
    markStmt: ReturnType<DatabaseSync['prepare']>
  ): void {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      const p = env.payload;

      switch (p.type) {
        case 'CREATE_FARM': {
          this.upsertFarmRow(p.farm);
          for (const plot of p.plots) {
            this.upsertPlotRow({ ...plot, cropHistory: plot.cropHistory ?? [] });
          }
          break;
        }
        case 'UPDATE_FARM': {
          const updated = next.farms.find((f) => f.id === p.farm.id);
          if (updated) this.upsertFarmRow(updated);
          break;
        }
        case 'DELETE_FARM': {
          if (prev.farms.length > 1) {
            this.db.prepare('DELETE FROM farms WHERE id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM farm_plots WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM crop_batches WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM fertilizer_logs WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM harvest_logs WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM expenses WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM activity_logs WHERE farm_id = ?').run(p.farmId);
            this.db.prepare('DELETE FROM inventory_items WHERE farm_id = ?').run(p.farmId);
            for (const op of next.operators) {
              this.upsertOperatorRow(op);
            }
          }
          break;
        }
        case 'CREATE_BATCH':
        case 'UPDATE_BATCH':
        case 'MOVE_BATCH_STAGE':
        case 'UPDATE_BATCH_SCHEDULE': {
          const prevPlots = new Map(prev.plots.map((x) => [x.id, x]));
          for (const plot of next.plots) {
            if (prevPlots.get(plot.id) !== plot) {
              this.upsertPlotRow(plot);
            }
          }
          const prevBatches = new Map(prev.cropBatches.map((x) => [x.id, x]));
          for (const batch of next.cropBatches) {
            if (prevBatches.get(batch.id) !== batch) {
              this.upsertBatchRow(batch);
            }
          }
          break;
        }
        case 'UPDATE_PLOT_STATUS': {
          const plot = next.plots.find((x) => x.id === p.plotId);
          if (plot) this.upsertPlotRow(plot);
          if (plot?.activeBatchId) {
            const batch = next.cropBatches.find((b) => b.id === plot.activeBatchId);
            if (batch) this.upsertBatchRow(batch);
          }
          break;
        }
        case 'LOG_FERTILIZER': {
          this.upsertFertilizerRow(p.log);
          const batch = next.cropBatches.find((b) => b.id === p.log.batchId);
          if (batch) this.upsertBatchRow(batch);
          if (p.stockItemId) {
            const inv = (next.inventory ?? []).find((i) => i.id === p.stockItemId);
            if (inv) this.upsertInventoryRow(inv);
          }
          if (p.autoLogCostExpense) {
            this.upsertExpenseRow(p.autoLogCostExpense);
          }
          break;
        }
        case 'LOG_HARVEST': {
          this.upsertHarvestRow(p.log);
          if (p.markBatchHarvested) {
            const batch = next.cropBatches.find((b) => b.id === p.log.batchId);
            if (batch) this.upsertBatchRow(batch);
            const plot = next.plots.find((x) => x.id === p.log.plotId);
            if (plot) this.upsertPlotRow(plot);
          }
          break;
        }
        case 'UPDATE_HARVEST': {
          const updated = next.harvestLogs.find((h) => h.id === p.log.id);
          if (updated) this.upsertHarvestRow(updated);
          break;
        }
        case 'MARK_HARVEST_PAID':
        case 'RECORD_HARVEST_PAYMENT': {
          const updated = next.harvestLogs.find((h) => h.id === p.logId);
          if (updated) this.upsertHarvestRow(updated);
          break;
        }
        case 'DELETE_HARVEST': {
          this.db.prepare('DELETE FROM harvest_logs WHERE id = ?').run(p.logId);
          break;
        }
        case 'LOG_EXPENSE':
        case 'UPDATE_EXPENSE': {
          const updated = next.expenses.find((e) => e.id === p.expense.id);
          if (updated) this.upsertExpenseRow(updated);
          break;
        }
        case 'DELETE_EXPENSE': {
          this.db.prepare('DELETE FROM expenses WHERE id = ?').run(p.expenseId);
          break;
        }
        case 'UPSERT_INVENTORY': {
          const updated = (next.inventory ?? []).find((i) => i.id === p.item.id);
          if (updated) this.upsertInventoryRow(updated);
          break;
        }
        case 'ADJUST_INVENTORY': {
          const updated = (next.inventory ?? []).find((i) => i.id === p.itemId);
          if (updated) this.upsertInventoryRow(updated);
          break;
        }
        case 'DELETE_INVENTORY': {
          this.db.prepare('DELETE FROM inventory_items WHERE id = ?').run(p.itemId);
          break;
        }
        case 'UPSERT_CROP_PRESET': {
          const preset = (next.cropPresets ?? []).find(
            (cp) => cp.id === (p.preset.id || cp.id) && cp.cropName === p.preset.cropName
          );
          if (preset) this.upsertPresetRow(preset);
          break;
        }
        case 'DELETE_CROP_PRESET': {
          this.db.prepare('DELETE FROM crop_presets WHERE id = ?').run(p.presetId);
          break;
        }
        case 'ADD_OPERATOR': {
          this.upsertOperatorRow(p.operator);
          break;
        }
        case 'UPDATE_PRESENCE': {
          const op = next.operators.find((o) => o.id === p.operatorId);
          if (op) this.upsertOperatorRow(op);
          break;
        }
        default:
          break;
      }

      // Insert new activity log if one was pushed by this mutation
      const newAct = next.activityLogs.find((a) => a.id === `act-${env.id}`);
      if (newAct) {
        this.upsertActivityRow(newAct);
        this.db.exec(`
          DELETE FROM activity_logs
          WHERE id NOT IN (SELECT id FROM activity_logs ORDER BY created_at DESC LIMIT 120);
        `);
      }

      const metaStmt = this.db.prepare(
        'INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)'
      );
      metaStmt.run('revision', String(next.revision));
      metaStmt.run('updatedAt', next.updatedAt);

      markStmt.run(env.id, env.clientId, env.operatorId, new Date().toISOString());
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  private upsertFarmRow(f: Farm): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO farms (id, name, code, sector_type, location, grid_rows, grid_cols, plot_prefix, area_hectares, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        f.id,
        f.name,
        f.code,
        f.sectorType,
        f.location,
        f.gridRows,
        f.gridCols,
        f.plotPrefix,
        f.areaHectares,
        f.notes,
        f.createdAt,
        f.updatedAt
      );
  }

  private upsertOperatorRow(op: Operator): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO operators (id, name, role, initials, avatar_color, active_farm_id, active_plot_id, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        op.id,
        op.name,
        op.role,
        op.initials,
        op.avatarColor,
        op.activeFarmId,
        op.activePlotId,
        op.lastSeenAt
      );
  }

  private upsertPlotRow(p: FarmPlot): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO farm_plots (id, farm_id, code, row_index, col_index, size_sqm, soil_type, irrigation_mode, moisture_percent, health_status, pest_alert, pest_note, active_batch_id, crop_history_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        p.id,
        p.farmId,
        p.code,
        p.rowIndex,
        p.colIndex,
        p.sizeSqm,
        p.soilType,
        p.irrigationMode,
        p.moisturePercent,
        p.healthStatus,
        p.pestAlert ? 1 : 0,
        p.pestNote,
        p.activeBatchId,
        JSON.stringify(Array.isArray(p.cropHistory) ? p.cropHistory : []),
        p.updatedAt
      );
  }

  private upsertBatchRow(b: CropBatch): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO crop_batches (id, farm_id, plot_id, batch_code, crop_name, variety, stage, planted_date, base_growth_days, target_yield_kg, seed_quantity, fertilizer_type, fertilizer_dosage, fertilizer_interval_days, last_fertilized_date, pest_alert, notes, assigned_operator_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        b.id,
        b.farmId,
        b.plotId,
        b.batchCode,
        b.cropName,
        b.variety,
        b.stage,
        b.plantedDate,
        b.baseGrowthDays,
        b.targetYieldKg,
        b.seedQuantity,
        b.fertilizerType,
        b.fertilizerDosage,
        b.fertilizerIntervalDays,
        b.lastFertilizedDate,
        b.pestAlert ? 1 : 0,
        b.notes,
        b.assignedOperatorId,
        b.createdAt,
        b.updatedAt
      );
  }

  private upsertFertilizerRow(fl: FertilizerLog): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO fertilizer_logs (id, farm_id, plot_id, batch_id, fertilizer_type, dosage, applied_date, operator_id, operator_name, photo_data_url, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        fl.id,
        fl.farmId,
        fl.plotId,
        fl.batchId,
        fl.fertilizerType,
        fl.dosage,
        fl.appliedDate,
        fl.operatorId,
        fl.operatorName,
        fl.photoDataUrl,
        fl.notes,
        fl.createdAt
      );
  }

  private upsertHarvestRow(hl: HarvestLog): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO harvest_logs (id, farm_id, plot_id, batch_id, crop_name, variety, harvest_date, weight_kg, unit_type, unit_qty, kg_per_unit, quality_grade, sale_status, sale_value_usd, amount_paid_usd, credit_due_date, buyer_name, operator_id, operator_name, photo_data_url, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        hl.id,
        hl.farmId,
        hl.plotId,
        hl.batchId,
        hl.cropName,
        hl.variety,
        hl.harvestDate,
        hl.weightKg,
        hl.unitType ?? 'kg',
        hl.unitQty ?? hl.weightKg,
        hl.kgPerUnit ?? 1,
        hl.qualityGrade,
        hl.saleStatus ?? 'paid',
        hl.saleValueUsd,
        hl.amountPaidUsd ?? (hl.saleStatus === 'paid' ? hl.saleValueUsd : 0),
        hl.creditDueDate ?? null,
        hl.buyerName,
        hl.operatorId,
        hl.operatorName,
        hl.photoDataUrl,
        hl.notes,
        hl.createdAt
      );
  }

  private upsertExpenseRow(ex: ExpenseEntry): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO expenses (id, farm_id, batch_id, category, title, amount_usd, incurred_date, vendor, operator_id, operator_name, photo_data_url, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ex.id,
        ex.farmId,
        ex.batchId,
        ex.category,
        ex.title,
        ex.amountUsd,
        ex.incurredDate,
        ex.vendor,
        ex.operatorId,
        ex.operatorName,
        ex.photoDataUrl,
        ex.notes,
        ex.createdAt
      );
  }

  private upsertActivityRow(ac: ActivityLogItem): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO activity_logs (id, farm_id, operator_id, operator_name, operator_color, event_type, message, plot_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ac.id,
        ac.farmId,
        ac.operatorId,
        ac.operatorName,
        ac.operatorColor,
        ac.eventType,
        ac.message,
        ac.plotCode,
        ac.createdAt
      );
  }

  private upsertInventoryRow(inv: InventoryItem): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO inventory_items (id, farm_id, name, category, qty, unit, unit_cost_usd, low_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        inv.id,
        inv.farmId,
        inv.name,
        inv.category,
        inv.qty,
        inv.unit,
        inv.unitCostUsd,
        inv.lowAt
      );
  }

  private upsertPresetRow(preset: CropPreset): void {
    const id = preset.id || `preset-${preset.cropName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    this.db
      .prepare(
        `INSERT OR REPLACE INTO crop_presets (id, crop_name, variety, base_growth_days, default_target_yield_kg, fertilizer_type, fertilizer_dosage, fertilizer_interval_days, seed_quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        preset.cropName,
        preset.variety,
        preset.baseGrowthDays,
        preset.defaultTargetYieldKg,
        preset.fertilizerType,
        preset.fertilizerDosage,
        preset.fertilizerIntervalDays,
        preset.seedQuantity
      );
  }

  private writeSnapshot(snap: FarmDatabaseSnapshot): void {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.exec(`
        DELETE FROM farms;
        DELETE FROM operators;
        DELETE FROM farm_plots;
        DELETE FROM crop_batches;
        DELETE FROM fertilizer_logs;
        DELETE FROM harvest_logs;
        DELETE FROM expenses;
        DELETE FROM activity_logs;
        DELETE FROM inventory_items;
        DELETE FROM crop_presets;
      `);

      const metaStmt = this.db.prepare(
        'INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)'
      );
      metaStmt.run('revision', String(snap.revision));
      metaStmt.run('updatedAt', snap.updatedAt);

      for (const f of snap.farms) this.upsertFarmRow(f);
      for (const op of snap.operators) this.upsertOperatorRow(op);
      for (const p of snap.plots) this.upsertPlotRow(p);
      for (const b of snap.cropBatches) this.upsertBatchRow(b);
      for (const fl of snap.fertilizerLogs) this.upsertFertilizerRow(fl);
      for (const hl of snap.harvestLogs) this.upsertHarvestRow(hl);
      for (const ex of snap.expenses) this.upsertExpenseRow(ex);
      for (const ac of snap.activityLogs.slice(0, 120)) this.upsertActivityRow(ac);
      for (const inv of snap.inventory ?? []) this.upsertInventoryRow(inv);
      for (const cp of snap.cropPresets ?? []) this.upsertPresetRow(cp);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
