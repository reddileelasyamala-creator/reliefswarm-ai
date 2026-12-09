import { COLLECTIONS } from '../services/firestoreService.js';
import {
  createRecord,
  generateId,
  getStorageMode,
  listRecords,
} from '../services/dataStore.js';
import {
  adjustInventoryAtomic,
  getInventorySummary,
  normalizeCategory,
} from '../services/inventoryService.js';
import { DEPOTS } from '../services/simulationSeed.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listInventory(_req, res, next) {
  try {
    const [summary, auditLogs] = await Promise.all([
      getInventorySummary(),
      listRecords(COLLECTIONS.INVENTORY_AUDIT_LOGS),
    ]);

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: summary.items,
      summary: {
        totalStock: summary.totalStock,
        totalAvailable: summary.totalAvailable,
        totalReserved: summary.totalReserved,
        byCategory: summary.byCategory,
        byUnit: summary.byUnit,
      },
      shortageAlerts: summary.shortageAlerts,
      auditLogs: auditLogs.slice(0, 25),
      depots: DEPOTS,
    });
  } catch (err) {
    next(err);
  }
}

export async function createInventoryItem(req, res, next) {
  try {
    const {
      itemName,
      category,
      quantityAvailable,
      totalStock,
      unit = 'units',
      depotId = 'depot-north',
      reorderThreshold = 50,
    } = req.body;

    const initialTotal = Number(totalStock ?? quantityAvailable);
    if (!Number.isFinite(initialTotal) || initialTotal < 0) {
      return next(new AppError('Initial stock must be >= 0.', 400, 'INVALID_STOCK_QUANTITY'));
    }

    const depot = DEPOTS.find((d) => d.id === depotId) || DEPOTS[0];
    const now = new Date().toISOString();
    const item = await createRecord(COLLECTIONS.INVENTORY, {
      id: generateId('inv'),
      depotId: depot.id,
      depotName: depot.name,
      depotLocation: depot.location,
      itemName: itemName.trim(),
      category: normalizeCategory(category),
      unit,
      totalStock: initialTotal,
      quantityAvailable: initialTotal,
      quantityReserved: 0,
      reorderThreshold: Math.max(0, Number(reorderThreshold)),
      updatedAt: now,
    });

    await createRecord(COLLECTIONS.INVENTORY_AUDIT_LOGS, {
      id: generateId('iaud'),
      action: 'create',
      inventoryId: item.id,
      itemName: item.itemName,
      depotId: depot.id,
      quantityDelta: initialTotal,
      before: { totalStock: 0, quantityReserved: 0, quantityAvailable: 0 },
      after: { totalStock: initialTotal, quantityReserved: 0, quantityAvailable: initialTotal },
      actorId: req.user?.id || 'system',
      reason: 'New SKU registered',
      createdAt: now,
    });

    return res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: item,
    });
  } catch (err) {
    return next(err);
  }
}

export async function adjustInventoryItem(req, res, next) {
  try {
    const updated = await adjustInventoryAtomic({
      id: req.params.id,
      addQuantity: req.body.addQuantity,
      quantityAvailable: req.body.quantityAvailable,
      totalStock: req.body.totalStock,
      reorderThreshold: req.body.reorderThreshold,
      actorId: req.user?.id || 'system',
    });

    return res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
}
