import { COLLECTIONS } from '../services/firestoreService.js';
import {
  createRecord,
  generateId,
  getRecordById,
  getStorageMode,
  listRecords,
} from '../services/dataStore.js';
import { DEPOTS } from '../services/simulationSeed.js';
import { computeCandidateRoutes } from '../services/routeService.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listRoutes(_req, res, next) {
  try {
    const [routes, affectedAreas, blockedRoads] = await Promise.all([
      listRecords(COLLECTIONS.ROUTES),
      listRecords(COLLECTIONS.AFFECTED_AREAS),
      listRecords(COLLECTIONS.BLOCKED_ROADS),
    ]);

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: routes,
      depots: DEPOTS,
      affectedAreas,
      blockedRoads,
    });
  } catch (err) {
    next(err);
  }
}

export async function planRoute(req, res, next) {
  try {
    const { originDepotId, destinationAreaId } = req.body;
    const depot = DEPOTS.find((d) => d.id === originDepotId);
    if (!depot) {
      return next(new AppError('Origin depot not found.', 404, 'DEPOT_NOT_FOUND'));
    }

    const area = await getRecordById(COLLECTIONS.AFFECTED_AREAS, destinationAreaId);
    if (!area) {
      return next(new AppError('Destination affected area not found.', 404, 'AREA_NOT_FOUND'));
    }

    const blockedRoads = await listRecords(COLLECTIONS.BLOCKED_ROADS);
    const plan = computeCandidateRoutes({
      origin: depot.location,
      destination: area.location,
      originName: depot.name,
      destinationName: area.name,
      blockedRoads,
    });

    const saved = await createRecord(COLLECTIONS.ROUTES, {
      id: generateId('rte'),
      disasterId: area.disasterId,
      originDepotId: depot.id,
      originDepotName: depot.name,
      destinationAreaId: area.id,
      destinationAreaName: area.name,
      ...plan,
      createdAt: new Date().toISOString(),
    });

    return res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: saved,
    });
  } catch (err) {
    return next(err);
  }
}

export async function reportBlockedRoad(req, res, next) {
  try {
    const { name, reason, start, end, severity = 'impassable' } = req.body;
    const road = await createRecord(COLLECTIONS.BLOCKED_ROADS, {
      id: generateId('road'),
      name: name.trim(),
      reason: reason.trim(),
      start,
      end,
      severity,
      verified: false,
      reportedAt: new Date().toISOString(),
    });

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: road,
    });
  } catch (err) {
    next(err);
  }
}
