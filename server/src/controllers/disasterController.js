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

export async function listDisasters(_req, res, next) {
  try {
    const [disasters, affectedAreas, blockedRoads] = await Promise.all([
      listRecords(COLLECTIONS.DISASTERS),
      listRecords(COLLECTIONS.AFFECTED_AREAS),
      listRecords(COLLECTIONS.BLOCKED_ROADS),
    ]);

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: disasters,
      affectedAreas,
      blockedRoads,
    });
  } catch (err) {
    next(err);
  }
}

export async function createDisaster(req, res, next) {
  try {
    const now = new Date().toISOString();
    const {
      title,
      type,
      severity,
      status = 'active',
      radiusKm = 10,
      epicenter = { lat: 13.045, lng: 80.235 },
      affectedAreaName,
      estimatedPopulation,
    } = req.body;

    const disaster = await createRecord(COLLECTIONS.DISASTERS, {
      id: generateId('dis'),
      title: title.trim(),
      type,
      severity,
      status,
      epicenter,
      radiusKm: Number(radiusKm) || 10,
      source: 'operator-console',
      detectedAt: now,
      updatedAt: now,
    });

    let createdArea = null;
    if (affectedAreaName) {
      createdArea = await createRecord(COLLECTIONS.AFFECTED_AREAS, {
        id: generateId('area'),
        disasterId: disaster.id,
        name: affectedAreaName.trim(),
        location: {
          lat: Number((epicenter.lat + 0.012).toFixed(5)),
          lng: Number((epicenter.lng + 0.014).toFixed(5)),
        },
        estimatedPopulation: Number(estimatedPopulation) || 1000,
        accessibilityStatus: severity === 'critical' ? 'restricted' : 'accessible',
        priorityScore: severity === 'critical' ? 90 : severity === 'high' ? 75 : 55,
        createdAt: now,
        updatedAt: now,
      });
    }

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: disaster,
      affectedArea: createdArea,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateDisaster(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await getRecordById(COLLECTIONS.DISASTERS, id);
    if (!existing) {
      return next(new AppError('Disaster event not found.', 404, 'DISASTER_NOT_FOUND'));
    }

    const updated = await updateRecord(COLLECTIONS.DISASTERS, id, {
      ...(req.body.title ? { title: req.body.title.trim() } : {}),
      ...(req.body.severity ? { severity: req.body.severity } : {}),
      ...(req.body.status ? { status: req.body.status } : {}),
      ...(req.body.radiusKm !== undefined ? { radiusKm: Number(req.body.radiusKm) } : {}),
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

export async function addAffectedArea(req, res, next) {
  try {
    const { id } = req.params;
    const disaster = await getRecordById(COLLECTIONS.DISASTERS, id);
    if (!disaster) {
      return next(new AppError('Disaster event not found.', 404, 'DISASTER_NOT_FOUND'));
    }

    const now = new Date().toISOString();
    const area = await createRecord(COLLECTIONS.AFFECTED_AREAS, {
      id: generateId('area'),
      disasterId: id,
      name: req.body.name.trim(),
      location: req.body.location || {
        lat: Number(((disaster.epicenter?.lat ?? 13.04) + 0.015).toFixed(5)),
        lng: Number(((disaster.epicenter?.lng ?? 80.23) - 0.012).toFixed(5)),
      },
      estimatedPopulation: Number(req.body.estimatedPopulation),
      accessibilityStatus: req.body.accessibilityStatus || 'restricted',
      priorityScore: Number(req.body.priorityScore) || 70,
      createdAt: now,
      updatedAt: now,
    });

    return res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: area,
    });
  } catch (err) {
    return next(err);
  }
}
