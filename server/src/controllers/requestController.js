import { COLLECTIONS } from '../services/firestoreService.js';
import {
  createRecord,
  generateId,
  getRecordById,
  getStorageMode,
  listRecords,
  updateRecord,
} from '../services/dataStore.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listRequests(_req, res, next) {
  try {
    const requests = await listRecords(COLLECTIONS.RELIEF_REQUESTS);
    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: requests,
    });
  } catch (err) {
    next(err);
  }
}

export async function createRequest(req, res, next) {
  try {
    const { disasterId, areaId, urgency, items, estimatedPopulation } = req.body;
    const area = await getRecordById(COLLECTIONS.AFFECTED_AREAS, areaId);
    const now = new Date().toISOString();

    const sanitizedItems = items.map((item) => ({
      category: item.category || 'other',
      itemName: String(item.itemName || 'Emergency Supply').trim(),
      quantity: Math.max(1, Number(item.quantity || 1)),
      unit: item.unit || 'units',
    }));

    const request = await createRecord(COLLECTIONS.RELIEF_REQUESTS, {
      id: generateId('req'),
      disasterId: disasterId || area?.disasterId || 'dis-baseline-01',
      areaId,
      areaName: area?.name || areaId,
      urgency,
      status: 'pending',
      estimatedPopulation: Number(estimatedPopulation ?? area?.estimatedPopulation ?? 500),
      items: sanitizedItems,
      aiPriorityRationale: null,
      createdAt: now,
      updatedAt: now,
    });

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: request,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateRequestStatus(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await getRecordById(COLLECTIONS.RELIEF_REQUESTS, id);
    if (!existing) {
      return next(new AppError('Relief request not found.', 404, 'REQUEST_NOT_FOUND'));
    }

    const updated = await updateRecord(COLLECTIONS.RELIEF_REQUESTS, id, {
      status: req.body.status,
      updatedAt: new Date().toISOString(),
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
