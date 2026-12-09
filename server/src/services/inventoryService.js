import { COLLECTIONS } from './firestoreService.js';
import { generateId, listRecords, runTransaction } from './dataStore.js';
import { AppError } from '../middleware/errorHandler.js';

const PRIMARY_CATEGORIES = ['food', 'water', 'medicine', 'emergency_kits'];

export function normalizeCategory(category) {
  const normalized = String(category || 'other').toLowerCase().trim();
  if (normalized === 'medical') return 'medicine';
  return normalized;
}

/**
 * Normalizes an inventory record so that:
 * Available Stock = Total Stock - Reserved Stock
 * always holds consistently.
 */
export function normalizeInventoryRecord(item) {
  const reserved = Math.max(0, Number(item.quantityReserved || 0));
  const total =
    item.totalStock !== undefined && item.totalStock !== null
      ? Math.max(0, Number(item.totalStock))
      : Math.max(0, Number(item.quantityAvailable || 0)) + reserved;
  const available = Math.max(0, total - reserved);

  return {
    ...item,
    category: normalizeCategory(item.category),
    totalStock: total,
    quantityReserved: reserved,
    quantityAvailable: available,
    reorderThreshold: Math.max(0, Number(item.reorderThreshold ?? 50)),
  };
}

/**
 * Single source of truth for inventory summary across Overview & Inventory pages.
 * Guarantees sum(byCategory[*].available) === totalAvailable.
 */
export function computeInventorySummary(rawInventory = []) {
  const items = rawInventory.map(normalizeInventoryRecord);

  const categoryMap = new Map();
  for (const cat of PRIMARY_CATEGORIES) {
    categoryMap.set(cat, {
      category: cat,
      totalStock: 0,
      available: 0,
      reserved: 0,
      skuCount: 0,
    });
  }

  const unitMap = new Map();
  let totalStock = 0;
  let totalReserved = 0;
  let totalAvailable = 0;

  for (const item of items) {
    totalStock += item.totalStock;
    totalReserved += item.quantityReserved;
    totalAvailable += item.quantityAvailable;

    if (!categoryMap.has(item.category)) {
      categoryMap.set(item.category, {
        category: item.category,
        totalStock: 0,
        available: 0,
        reserved: 0,
        skuCount: 0,
      });
    }
    const catEntry = categoryMap.get(item.category);
    catEntry.totalStock += item.totalStock;
    catEntry.available += item.quantityAvailable;
    catEntry.reserved += item.quantityReserved;
    catEntry.skuCount += 1;

    const unit = item.unit || 'units';
    if (!unitMap.has(unit)) {
      unitMap.set(unit, { unit, totalStock: 0, available: 0, reserved: 0 });
    }
    const unitEntry = unitMap.get(unit);
    unitEntry.totalStock += item.totalStock;
    unitEntry.available += item.quantityAvailable;
    unitEntry.reserved += item.quantityReserved;
  }

  const shortageAlerts = items.filter(
    (item) => item.quantityAvailable <= item.reorderThreshold
  );

  return {
    items,
    totalStock,
    totalReserved,
    totalAvailable,
    shortageAlerts,
    byCategory: Array.from(categoryMap.values()),
    byUnit: Array.from(unitMap.values()),
  };
}

export async function getInventorySummary() {
  const raw = await listRecords(COLLECTIONS.INVENTORY);
  return computeInventorySummary(raw);
}

function aggregateManifestQuantities(items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(
      'Delivery manifest must contain at least one supply item.',
      400,
      'EMPTY_MANIFEST'
    );
  }

  const aggregated = new Map();
  for (const entry of items) {
    const inventoryId = String(entry.inventoryId || '').trim();
    const quantity = Number(entry.quantity);

    if (!inventoryId) {
      throw new AppError('Each manifest item must specify inventoryId.', 400, 'INVALID_MANIFEST');
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new AppError(
        `Manifest item quantity must be a positive number (got ${entry.quantity}).`,
        400,
        'INVALID_QUANTITY'
      );
    }

    aggregated.set(inventoryId, (aggregated.get(inventoryId) || 0) + quantity);
  }

  return aggregated;
}

function writeInventoryAudit(tx, {
  action,
  inventoryItem,
  before,
  after,
  quantityDelta,
  referenceId = null,
  actorId = 'system',
  reason = '',
}) {
  return tx.create(COLLECTIONS.INVENTORY_AUDIT_LOGS, {
    id: generateId('iaud'),
    action,
    inventoryId: inventoryItem.id,
    itemName: inventoryItem.itemName,
    depotId: inventoryItem.depotId,
    quantityDelta,
    before,
    after,
    referenceId,
    actorId,
    reason,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Atomically reserves inventory inside a transaction with idempotency protection.
 */
export async function reserveInventoryInTx(
  tx,
  { items, referenceId = null, idempotencyKey = null, actorId = 'system' }
) {
  const now = new Date().toISOString();

  if (idempotencyKey) {
    const existingKey = await tx.get(COLLECTIONS.IDEMPOTENCY_KEYS, idempotencyKey);
    if (existingKey) {
      return { idempotentReplay: true, manifest: existingKey.resultManifest || [] };
    }
  }

  const neededByInventoryId = aggregateManifestQuantities(items);

  // Read all target inventory documents BEFORE performing any writes (Firestore tx rule)
  const loadedItems = new Map();
  for (const inventoryId of neededByInventoryId.keys()) {
    const raw = await tx.get(COLLECTIONS.INVENTORY, inventoryId);
    if (!raw) {
      throw new AppError(
        `Inventory item "${inventoryId}" was not found.`,
        404,
        'INVENTORY_NOT_FOUND'
      );
    }
    loadedItems.set(inventoryId, normalizeInventoryRecord(raw));
  }

  // Validate sufficient available stock across all items before any write
  for (const [inventoryId, neededQty] of neededByInventoryId.entries()) {
    const inv = loadedItems.get(inventoryId);
    if (inv.quantityAvailable < neededQty) {
      throw new AppError(
        `Insufficient available stock for "${inv.itemName}": requested ${neededQty}, available ${inv.quantityAvailable}.`,
        409,
        'INSUFFICIENT_INVENTORY'
      );
    }
  }

  // Commit atomic reservations + audit trail
  const reservedManifest = [];
  for (const [inventoryId, neededQty] of neededByInventoryId.entries()) {
    const inv = loadedItems.get(inventoryId);
    const nextReserved = inv.quantityReserved + neededQty;
    const nextAvailable = inv.totalStock - nextReserved;

    if (nextAvailable < 0 || nextReserved > inv.totalStock) {
      throw new AppError('Inventory invariant violation prevented.', 409, 'NEGATIVE_STOCK_PREVENTED');
    }

    tx.update(
      COLLECTIONS.INVENTORY,
      inventoryId,
      {
        totalStock: inv.totalStock,
        quantityReserved: nextReserved,
        quantityAvailable: nextAvailable,
        updatedAt: now,
      },
      inv
    );

    writeInventoryAudit(tx, {
      action: 'reserve',
      inventoryItem: inv,
      before: {
        totalStock: inv.totalStock,
        quantityReserved: inv.quantityReserved,
        quantityAvailable: inv.quantityAvailable,
      },
      after: {
        totalStock: inv.totalStock,
        quantityReserved: nextReserved,
        quantityAvailable: nextAvailable,
      },
      quantityDelta: neededQty,
      referenceId,
      actorId,
      reason: 'Atomic stock reservation',
    });

    reservedManifest.push({
      inventoryId: inv.id,
      depotId: inv.depotId,
      depotName: inv.depotName,
      itemName: inv.itemName,
      category: inv.category,
      unit: inv.unit,
      quantity: neededQty,
    });
  }

  if (idempotencyKey) {
    tx.create(COLLECTIONS.IDEMPOTENCY_KEYS, {
      id: idempotencyKey,
      operation: 'reserve',
      referenceId,
      resultManifest: reservedManifest,
      createdAt: now,
    });
  }

  return { idempotentReplay: false, manifest: reservedManifest };
}

/**
 * Atomically releases reserved inventory back to available stock (e.g. on rejection or cycle rollback).
 */
export async function releaseInventoryInTx(
  tx,
  { items = [], referenceId = null, idempotencyKey = null, actorId = 'system', reason = 'Reservation released' }
) {
  if (!items || items.length === 0) return { released: [] };
  const now = new Date().toISOString();

  if (idempotencyKey) {
    const existingKey = await tx.get(COLLECTIONS.IDEMPOTENCY_KEYS, idempotencyKey);
    if (existingKey) {
      return { idempotentReplay: true, released: existingKey.resultManifest || [] };
    }
  }

  const releaseById = new Map();
  for (const item of items) {
    const qty = Number(item.quantity || 0);
    if (item.inventoryId && qty > 0) {
      releaseById.set(item.inventoryId, (releaseById.get(item.inventoryId) || 0) + qty);
    }
  }

  const loaded = new Map();
  for (const invId of releaseById.keys()) {
    const raw = await tx.get(COLLECTIONS.INVENTORY, invId);
    if (raw) {
      loaded.set(invId, normalizeInventoryRecord(raw));
    }
  }

  const released = [];
  for (const [invId, requestedRelease] of releaseById.entries()) {
    const inv = loaded.get(invId);
    if (!inv) continue;

    const releaseQty = Math.min(requestedRelease, inv.quantityReserved);
    const nextReserved = Math.max(0, inv.quantityReserved - releaseQty);
    const nextAvailable = inv.totalStock - nextReserved;

    tx.update(
      COLLECTIONS.INVENTORY,
      invId,
      {
        totalStock: inv.totalStock,
        quantityReserved: nextReserved,
        quantityAvailable: nextAvailable,
        updatedAt: now,
      },
      inv
    );

    if (releaseQty > 0) {
      writeInventoryAudit(tx, {
        action: 'release',
        inventoryItem: inv,
        before: {
          totalStock: inv.totalStock,
          quantityReserved: inv.quantityReserved,
          quantityAvailable: inv.quantityAvailable,
        },
        after: {
          totalStock: inv.totalStock,
          quantityReserved: nextReserved,
          quantityAvailable: nextAvailable,
        },
        quantityDelta: releaseQty,
        referenceId,
        actorId,
        reason,
      });
    }

    released.push({ inventoryId: invId, quantityReleased: releaseQty });
  }

  if (idempotencyKey) {
    tx.create(COLLECTIONS.IDEMPOTENCY_KEYS, {
      id: idempotencyKey,
      operation: 'release',
      referenceId,
      resultManifest: released,
      createdAt: now,
    });
  }

  return { idempotentReplay: false, released };
}

/**
 * Atomically deducts both totalStock and quantityReserved when delivery completion is confirmed.
 * Keeps Available Stock = Total Stock - Reserved Stock invariant intact.
 */
export async function deductDeliveredInventoryInTx(
  tx,
  { items = [], referenceId = null, idempotencyKey = null, actorId = 'system' }
) {
  if (!items || items.length === 0) return { deducted: [] };
  const now = new Date().toISOString();

  if (idempotencyKey) {
    const existingKey = await tx.get(COLLECTIONS.IDEMPOTENCY_KEYS, idempotencyKey);
    if (existingKey) {
      return { idempotentReplay: true, deducted: existingKey.resultManifest || [] };
    }
  }

  const deductById = new Map();
  for (const item of items) {
    const qty = Number(item.quantity || 0);
    if (item.inventoryId && qty > 0) {
      deductById.set(item.inventoryId, (deductById.get(item.inventoryId) || 0) + qty);
    }
  }

  const loaded = new Map();
  for (const invId of deductById.keys()) {
    const raw = await tx.get(COLLECTIONS.INVENTORY, invId);
    if (raw) {
      loaded.set(invId, normalizeInventoryRecord(raw));
    }
  }

  const deducted = [];
  for (const [invId, qty] of deductById.entries()) {
    const inv = loaded.get(invId);
    if (!inv) continue;

    if (inv.quantityReserved < qty || inv.totalStock < qty) {
      throw new AppError(
        `Cannot complete delivery deduction for "${inv.itemName}": reserved=${inv.quantityReserved}, total=${inv.totalStock}, requested=${qty}.`,
        409,
        'INVALID_DEDUCTION_STATE'
      );
    }

    const nextTotal = inv.totalStock - qty;
    const nextReserved = inv.quantityReserved - qty;
    const nextAvailable = nextTotal - nextReserved;

    tx.update(
      COLLECTIONS.INVENTORY,
      invId,
      {
        totalStock: nextTotal,
        quantityReserved: nextReserved,
        quantityAvailable: nextAvailable,
        updatedAt: now,
      },
      inv
    );

    writeInventoryAudit(tx, {
      action: 'deduct',
      inventoryItem: inv,
      before: {
        totalStock: inv.totalStock,
        quantityReserved: inv.quantityReserved,
        quantityAvailable: inv.quantityAvailable,
      },
      after: {
        totalStock: nextTotal,
        quantityReserved: nextReserved,
        quantityAvailable: nextAvailable,
      },
      quantityDelta: -qty,
      referenceId,
      actorId,
      reason: 'Delivery completed — stock consumed',
    });

    deducted.push({ inventoryId: invId, quantityDeducted: qty });
  }

  if (idempotencyKey) {
    tx.create(COLLECTIONS.IDEMPOTENCY_KEYS, {
      id: idempotencyKey,
      operation: 'deduct',
      referenceId,
      resultManifest: deducted,
      createdAt: now,
    });
  }

  return { idempotentReplay: false, deducted };
}

export async function reserveInventoryAtomic(params) {
  return runTransaction((tx) => reserveInventoryInTx(tx, params));
}

export async function releaseInventoryAtomic(params) {
  return runTransaction((tx) => releaseInventoryInTx(tx, params));
}

export async function adjustInventoryAtomic({
  id,
  addQuantity,
  quantityAvailable,
  totalStock,
  reorderThreshold,
  actorId = 'system',
}) {
  return runTransaction(async (tx) => {
    const raw = await tx.get(COLLECTIONS.INVENTORY, id);
    if (!raw) {
      throw new AppError('Inventory item not found.', 404, 'INVENTORY_NOT_FOUND');
    }
    const inv = normalizeInventoryRecord(raw);
    const now = new Date().toISOString();

    let nextTotal = inv.totalStock;
    if (addQuantity !== undefined && addQuantity !== null) {
      nextTotal = inv.totalStock + Number(addQuantity);
    } else if (totalStock !== undefined && totalStock !== null) {
      nextTotal = Number(totalStock);
    } else if (quantityAvailable !== undefined && quantityAvailable !== null) {
      nextTotal = Number(quantityAvailable) + inv.quantityReserved;
    }

    if (!Number.isFinite(nextTotal) || nextTotal < 0) {
      throw new AppError('Total stock cannot be negative.', 400, 'INVALID_STOCK_QUANTITY');
    }
    const nextAvailable = nextTotal - inv.quantityReserved;
    if (nextAvailable < 0) {
      throw new AppError(
        `Cannot reduce total stock below reserved quantity (${inv.quantityReserved}).`,
        409,
        'NEGATIVE_STOCK_PREVENTED'
      );
    }

    const nextThreshold =
      reorderThreshold !== undefined ? Math.max(0, Number(reorderThreshold)) : inv.reorderThreshold;

    const updated = tx.update(
      COLLECTIONS.INVENTORY,
      id,
      {
        totalStock: nextTotal,
        quantityReserved: inv.quantityReserved,
        quantityAvailable: nextAvailable,
        reorderThreshold: nextThreshold,
        updatedAt: now,
      },
      inv
    );

    writeInventoryAudit(tx, {
      action: addQuantity && Number(addQuantity) > 0 ? 'restock' : 'adjust',
      inventoryItem: inv,
      before: {
        totalStock: inv.totalStock,
        quantityReserved: inv.quantityReserved,
        quantityAvailable: inv.quantityAvailable,
      },
      after: {
        totalStock: nextTotal,
        quantityReserved: inv.quantityReserved,
        quantityAvailable: nextAvailable,
      },
      quantityDelta: nextTotal - inv.totalStock,
      actorId,
      reason: 'Manual inventory adjustment',
    });

    return updated;
  });
}
