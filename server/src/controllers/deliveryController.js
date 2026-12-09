import { COLLECTIONS } from '../services/firestoreService.js';
import {
  generateId,
  getStorageMode,
  listRecords,
  runTransaction,
} from '../services/dataStore.js';
import {
  deductDeliveredInventoryInTx,
  releaseInventoryInTx,
  reserveInventoryInTx,
} from '../services/inventoryService.js';
import { calculateManifestWeightKg, isVehicleSuitable } from '../agents/vehicleAllocationAgent.js';
import { AppError } from '../middleware/errorHandler.js';

const VALID_TRANSITIONS = {
  approved: ['assigned', 'in_transit'],
  assigned: ['in_transit'],
  in_transit: ['delivered'],
};

function createHumanDecisionLog(tx, { disasterId, deliveryId, action, operator, operatorNote }) {
  return tx.create(COLLECTIONS.AGENT_LOGS, {
    id: generateId('log'),
    cycleId: 'human-oversight',
    disasterId: disasterId || null,
    agentId: 'human-operator',
    agentName: operator?.displayName || operator?.email || 'Command Operator',
    eventType: `delivery.${action}`,
    summary: `Operator ${operator?.email || operator?.id || 'unknown'} (${operator?.role || 'OPERATOR'}) ${action} delivery ${deliveryId}.${operatorNote ? ` Note: ${operatorNote}` : ''}`,
    decisionMode: 'human-approval',
    metadata: {
      deliveryId,
      action,
      operatorId: operator?.id || null,
      operatorRole: operator?.role || null,
    },
    status: action === 'rejected' ? 'warning' : 'success',
    createdAt: new Date().toISOString(),
  });
}

export async function listDeliveries(_req, res, next) {
  try {
    const deliveries = await listRecords(COLLECTIONS.DELIVERIES);
    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: deliveries,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Manual delivery creation using the same validated atomic reservation
 * and vehicle capacity/availability checks as coordinator-generated deliveries.
 */
export async function createDelivery(req, res, next) {
  try {
    const { requestId, vehicleId, manifest, idempotencyKey } = req.body;
    const actorId = req.user?.id || 'operator';

    const delivery = await runTransaction(async (tx) => {
      if (idempotencyKey) {
        const existingKey = await tx.get(COLLECTIONS.IDEMPOTENCY_KEYS, `del:${idempotencyKey}`);
        if (existingKey?.deliveryId) {
          const prior = await tx.get(COLLECTIONS.DELIVERIES, existingKey.deliveryId);
          if (prior) return prior;
        }
      }

      const [requestRecord, vehicle, allDeliveries] = await Promise.all([
        tx.get(COLLECTIONS.RELIEF_REQUESTS, requestId),
        tx.get(COLLECTIONS.VEHICLES, vehicleId),
        tx.list(COLLECTIONS.DELIVERIES),
      ]);

      if (!requestRecord) {
        throw new AppError('Relief request not found.', 404, 'REQUEST_NOT_FOUND');
      }
      if (['fulfilled', 'cancelled'].includes(requestRecord.status)) {
        throw new AppError(
          `Cannot create delivery for relief request in "${requestRecord.status}" status.`,
          400,
          'INVALID_REQUEST_STATE'
        );
      }

      const duplicateForRequest = allDeliveries.find(
        (d) =>
          d.requestId === requestId &&
          ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status)
      );
      if (duplicateForRequest) {
        throw new AppError(
          `Relief request "${requestId}" already has an active delivery (${duplicateForRequest.id}).`,
          409,
          'DUPLICATE_ACTIVE_DELIVERY'
        );
      }

      if (!vehicle) {
        throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
      }

      const deliveryId = generateId('del');
      const { manifest: reservedManifest } = await reserveInventoryInTx(tx, {
        items: manifest,
        referenceId: deliveryId,
        idempotencyKey: idempotencyKey ? `res:${idempotencyKey}` : null,
        actorId,
      });

      const payloadWeightKg = calculateManifestWeightKg(reservedManifest);
      const vehicleInActiveDelivery = allDeliveries.some(
        (d) =>
          d.vehicleId === vehicle.id &&
          ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status)
      );

      if (vehicleInActiveDelivery) {
        throw new AppError(
          `Vehicle ${vehicle.callSign} is already attached to an active delivery.`,
          409,
          'VEHICLE_ALREADY_ASSIGNED'
        );
      }

      const suitability = isVehicleSuitable(vehicle, { estimatedPayloadKg: payloadWeightKg });
      if (!suitability.suitable) {
        throw new AppError(suitability.reason, 409, 'VEHICLE_UNSUITABLE');
      }

      const now = new Date().toISOString();
      const created = tx.create(COLLECTIONS.DELIVERIES, {
        id: deliveryId,
        disasterId: requestRecord.disasterId,
        requestId: requestRecord.id,
        areaId: requestRecord.areaId,
        areaName: requestRecord.areaName,
        originDepotId: reservedManifest[0]?.depotId || vehicle.homeDepotId,
        originDepotName: reservedManifest[0]?.depotName || vehicle.homeDepotId,
        vehicleId: vehicle.id,
        vehicleCallSign: vehicle.callSign,
        manifest: reservedManifest,
        estimatedPayloadKg: payloadWeightKg,
        routeSummary: null,
        allocationExplanation: `Manual delivery proposal (${payloadWeightKg} kg) with atomically reserved stock and vehicle ${vehicle.callSign} (${vehicle.capacityKg} kg capacity). Awaiting human approval before dispatch.`,
        status: 'pending',
        approvalStatus: 'pending',
        approvalNote: null,
        approvedAt: null,
        approvedBy: null,
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
      });

      tx.update(
        COLLECTIONS.RELIEF_REQUESTS,
        requestRecord.id,
        { status: 'assessed', updatedAt: now },
        requestRecord
      );

      if (idempotencyKey) {
        tx.create(COLLECTIONS.IDEMPOTENCY_KEYS, {
          id: `del:${idempotencyKey}`,
          operation: 'createDelivery',
          deliveryId: created.id,
          createdAt: now,
        });
      }

      return created;
    });

    return res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: delivery,
    });
  } catch (err) {
    return next(err);
  }
}

export async function approveDelivery(req, res, next) {
  try {
    const { id } = req.params;
    const { note = '', vehicleId: overrideVehicleId } = req.body || {};

    const updatedDelivery = await runTransaction(async (tx) => {
      const delivery = await tx.get(COLLECTIONS.DELIVERIES, id);
      if (!delivery) {
        throw new AppError('Delivery not found.', 404, 'DELIVERY_NOT_FOUND');
      }

      if (delivery.status !== 'pending' || delivery.approvalStatus !== 'pending') {
        throw new AppError(
          `Delivery cannot be approved from status "${delivery.status}".`,
          409,
          'INVALID_APPROVAL_STATE'
        );
      }

      if (!Array.isArray(delivery.manifest) || delivery.manifest.length === 0) {
        throw new AppError(
          'Cannot approve a delivery with an empty manifest.',
          400,
          'EMPTY_MANIFEST'
        );
      }

      // Verify inventory reservation still backs this manifest
      for (const item of delivery.manifest) {
        const inv = await tx.get(COLLECTIONS.INVENTORY, item.inventoryId);
        if (!inv || Number(inv.quantityReserved || 0) < Number(item.quantity || 0)) {
          throw new AppError(
            `Reserved stock check failed for "${item.itemName}".`,
            409,
            'RESERVATION_MISMATCH'
          );
        }
      }

      const targetVehicleId = overrideVehicleId || delivery.vehicleId;
      let chosenVehicle = null;
      if (targetVehicleId) {
        const allDeliveries = await tx.list(COLLECTIONS.DELIVERIES);
        chosenVehicle = await tx.get(COLLECTIONS.VEHICLES, targetVehicleId);
        if (!chosenVehicle) {
          throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
        }

        const activeConflict = allDeliveries.some(
          (d) =>
            d.id !== id &&
            d.vehicleId === chosenVehicle.id &&
            ['approved', 'assigned', 'in_transit'].includes(d.status)
        );
        if (activeConflict) {
          throw new AppError(
            `Vehicle ${chosenVehicle.callSign} is already assigned to another active delivery.`,
            409,
            'VEHICLE_ALREADY_ASSIGNED'
          );
        }

        const payloadKg = calculateManifestWeightKg(delivery.manifest);
        const suitability = isVehicleSuitable(chosenVehicle, { estimatedPayloadKg: payloadKg });
        if (!suitability.suitable) {
          throw new AppError(suitability.reason, 409, 'VEHICLE_UNSUITABLE');
        }
      }

      const reqRecord = delivery.requestId
        ? await tx.get(COLLECTIONS.RELIEF_REQUESTS, delivery.requestId)
        : null;

      const now = new Date().toISOString();
      const nextStatus = chosenVehicle ? 'assigned' : 'approved';

      const saved = tx.update(
        COLLECTIONS.DELIVERIES,
        id,
        {
          status: nextStatus,
          approvalStatus: 'approved',
          approvalNote: note || 'Approved by command operator',
          approvedAt: now,
          approvedBy: req.user?.id || 'operator',
          vehicleId: chosenVehicle?.id || null,
          vehicleCallSign: chosenVehicle?.callSign || null,
          updatedAt: now,
        },
        delivery
      );

      if (chosenVehicle) {
        tx.update(
          COLLECTIONS.VEHICLES,
          chosenVehicle.id,
          {
            status: 'assigned',
            assignedDeliveryId: id,
            updatedAt: now,
          },
          chosenVehicle
        );
      }

      if (reqRecord) {
        tx.update(
          COLLECTIONS.RELIEF_REQUESTS,
          reqRecord.id,
          { status: 'allocated', updatedAt: now },
          reqRecord
        );
      }

      createHumanDecisionLog(tx, {
        disasterId: delivery.disasterId,
        deliveryId: id,
        action: 'approved',
        operator: req.user,
        operatorNote: note,
      });

      return saved;
    });

    return res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: updatedDelivery,
    });
  } catch (err) {
    return next(err);
  }
}

export async function rejectDelivery(req, res, next) {
  try {
    const { id } = req.params;
    const { note = 'Rejected by operator' } = req.body || {};

    const updatedDelivery = await runTransaction(async (tx) => {
      const delivery = await tx.get(COLLECTIONS.DELIVERIES, id);
      if (!delivery) {
        throw new AppError('Delivery not found.', 404, 'DELIVERY_NOT_FOUND');
      }

      if (delivery.status !== 'pending' || delivery.approvalStatus !== 'pending') {
        throw new AppError(
          `Delivery cannot be rejected from status "${delivery.status}".`,
          409,
          'INVALID_REJECTION_STATE'
        );
      }

      const reqRecord = delivery.requestId
        ? await tx.get(COLLECTIONS.RELIEF_REQUESTS, delivery.requestId)
        : null;

      await releaseInventoryInTx(tx, {
        items: delivery.manifest || [],
        referenceId: id,
        idempotencyKey: `rej:${id}`,
        actorId: req.user?.id || 'operator',
        reason: `Delivery ${id} rejected: ${note}`,
      });

      const now = new Date().toISOString();

      if (reqRecord) {
        tx.update(
          COLLECTIONS.RELIEF_REQUESTS,
          reqRecord.id,
          { status: 'pending', updatedAt: now },
          reqRecord
        );
      }

      const saved = tx.update(
        COLLECTIONS.DELIVERIES,
        id,
        {
          status: 'rejected',
          approvalStatus: 'rejected',
          approvalNote: note,
          rejectedBy: req.user?.id || 'operator',
          updatedAt: now,
        },
        delivery
      );

      createHumanDecisionLog(tx, {
        disasterId: delivery.disasterId,
        deliveryId: id,
        action: 'rejected',
        operator: req.user,
        operatorNote: note,
      });

      return saved;
    });

    return res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: updatedDelivery,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateDeliveryStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status: nextStatus, vehicleId: assignVehicleId } = req.body;

    const updated = await runTransaction(async (tx) => {
      const delivery = await tx.get(COLLECTIONS.DELIVERIES, id);
      if (!delivery) {
        throw new AppError('Delivery not found.', 404, 'DELIVERY_NOT_FOUND');
      }

      if (delivery.approvalStatus !== 'approved') {
        throw new AppError(
          'Human approval is required before dispatching or updating delivery transit status.',
          403,
          'HUMAN_APPROVAL_REQUIRED'
        );
      }

      if (delivery.status === 'delivered') {
        throw new AppError(
          'Delivery has already been completed and cannot be updated again.',
          409,
          'DUPLICATE_DELIVERY_COMPLETION'
        );
      }

      const allowedNext = VALID_TRANSITIONS[delivery.status] || [];
      if (!allowedNext.includes(nextStatus)) {
        throw new AppError(
          `Cannot transition delivery from "${delivery.status}" to "${nextStatus}".`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      const effectiveVehicleId = assignVehicleId || delivery.vehicleId;
      if (!effectiveVehicleId) {
        throw new AppError(
          'A suitable vehicle must be assigned before dispatching delivery.',
          400,
          'VEHICLE_REQUIRED'
        );
      }

      const vehicle = await tx.get(COLLECTIONS.VEHICLES, effectiveVehicleId);
      if (!vehicle) {
        throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
      }

      const reqRecord = delivery.requestId
        ? await tx.get(COLLECTIONS.RELIEF_REQUESTS, delivery.requestId)
        : null;
      const areaRecord = delivery.areaId
        ? await tx.get(COLLECTIONS.AFFECTED_AREAS, delivery.areaId)
        : null;

      const now = new Date().toISOString();
      const updates = {
        status: nextStatus,
        vehicleId: vehicle.id,
        vehicleCallSign: vehicle.callSign,
        updatedAt: now,
      };

      if (nextStatus === 'assigned') {
        const payloadKg = calculateManifestWeightKg(delivery.manifest);
        const suitability = isVehicleSuitable(vehicle, { estimatedPayloadKg: payloadKg });
        if (!suitability.suitable) {
          throw new AppError(suitability.reason, 409, 'VEHICLE_UNSUITABLE');
        }
        tx.update(
          COLLECTIONS.VEHICLES,
          vehicle.id,
          { status: 'assigned', assignedDeliveryId: id, updatedAt: now },
          vehicle
        );
      }

      if (nextStatus === 'in_transit') {
        updates.dispatchedAt = now;
        tx.update(
          COLLECTIONS.VEHICLES,
          vehicle.id,
          { status: 'en-route', assignedDeliveryId: id, updatedAt: now },
          vehicle
        );
        if (reqRecord) {
          tx.update(
            COLLECTIONS.RELIEF_REQUESTS,
            reqRecord.id,
            { status: 'in-transit', updatedAt: now },
            reqRecord
          );
        }
      }

      if (nextStatus === 'delivered') {
        updates.deliveredAt = now;

        await deductDeliveredInventoryInTx(tx, {
          items: delivery.manifest || [],
          referenceId: id,
          idempotencyKey: `deliv:${id}`,
          actorId: req.user?.id || 'operator',
        });

        tx.update(
          COLLECTIONS.VEHICLES,
          vehicle.id,
          {
            status: 'available',
            assignedDeliveryId: null,
            ...(areaRecord?.location ? { currentLocation: areaRecord.location } : {}),
            updatedAt: now,
          },
          vehicle
        );

        if (reqRecord) {
          tx.update(
            COLLECTIONS.RELIEF_REQUESTS,
            reqRecord.id,
            { status: 'fulfilled', updatedAt: now },
            reqRecord
          );
        }
      }

      const saved = tx.update(COLLECTIONS.DELIVERIES, id, updates, delivery);

      tx.create(COLLECTIONS.AGENT_LOGS, {
        id: generateId('log'),
        cycleId: 'delivery-telemetry',
        disasterId: delivery.disasterId,
        agentId: 'delivery-tracking',
        agentName: 'Delivery Tracking Agent',
        eventType: `delivery.${nextStatus}`,
        summary: `Delivery ${id} transitioned to ${nextStatus} by ${req.user?.email || 'operator'}.`,
        decisionMode: 'deterministic',
        status: 'success',
        createdAt: now,
      });

      return saved;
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
