import { COLLECTIONS } from '../services/firestoreService.js';
import {
  createRecord,
  generateId,
  getRecordById,
  getStorageMode,
  listRecords,
  updateRecord,
} from '../services/dataStore.js';
import { DEPOTS } from '../services/simulationSeed.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listFleet(_req, res, next) {
  try {
    const [vehicles, deliveries] = await Promise.all([
      listRecords(COLLECTIONS.VEHICLES),
      listRecords(COLLECTIONS.DELIVERIES),
    ]);

    const deliveryMap = new Map(deliveries.map((d) => [d.id, d]));
    const enriched = vehicles.map((v) => ({
      ...v,
      assignedDelivery: v.assignedDeliveryId ? deliveryMap.get(v.assignedDeliveryId) || null : null,
    }));

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: enriched,
      depots: DEPOTS,
    });
  } catch (err) {
    next(err);
  }
}

export async function registerVehicle(req, res, next) {
  try {
    const {
      callSign,
      vehicleType,
      capacityKg,
      homeDepotId = 'depot-north',
      currentLocation,
    } = req.body;

    const depot = DEPOTS.find((d) => d.id === homeDepotId) || DEPOTS[0];
    const vehicle = await createRecord(COLLECTIONS.VEHICLES, {
      id: generateId('veh'),
      callSign: callSign.trim().toUpperCase(),
      vehicleType,
      capacityKg: Number(capacityKg),
      status: 'available',
      homeDepotId: depot.id,
      currentLocation: currentLocation || depot.location,
      assignedDeliveryId: null,
      updatedAt: new Date().toISOString(),
    });

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: vehicle,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateVehicle(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await getRecordById(COLLECTIONS.VEHICLES, id);
    if (!existing) {
      return next(new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND'));
    }

    const updated = await updateRecord(COLLECTIONS.VEHICLES, id, {
      ...(req.body.status ? { status: req.body.status } : {}),
      ...(req.body.currentLocation ? { currentLocation: req.body.currentLocation } : {}),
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
