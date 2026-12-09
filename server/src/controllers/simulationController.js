import { COLLECTIONS, isFirestoreActive } from '../services/firestoreService.js';
import { createRecord, getStorageMode, resetMemoryStore } from '../services/dataStore.js';
import { buildFloodEmergencyScenario } from '../services/simulationSeed.js';
import { getCoordinatorAgent } from '../agents/index.js';

export async function simulateFloodEmergency(req, res, next) {
  try {
    const { runSwarm = true, idempotencyKey = null } = req.body || {};
    const scenario = buildFloodEmergencyScenario();

    await createRecord(COLLECTIONS.DISASTERS, scenario.disaster);
    for (const area of scenario.affectedAreas) {
      await createRecord(COLLECTIONS.AFFECTED_AREAS, area);
    }
    for (const request of scenario.reliefRequests) {
      await createRecord(COLLECTIONS.RELIEF_REQUESTS, request);
    }
    for (const road of scenario.blockedRoads) {
      await createRecord(COLLECTIONS.BLOCKED_ROADS, road);
    }

    let swarmResult = null;
    if (runSwarm) {
      const coordinator = getCoordinatorAgent();
      swarmResult = await coordinator.execute({
        disasterId: scenario.disaster.id,
        idempotencyKey: idempotencyKey || `sim-${scenario.disaster.id}`,
        actorId: req.user?.id || 'simulation',
      });
    }

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      isSimulated: true,
      message:
        'Simulated Flood Emergency injected with affected areas, relief requests, and flooded road blockage.',
      data: {
        disaster: scenario.disaster,
        affectedAreas: scenario.affectedAreas,
        reliefRequests: scenario.reliefRequests,
        blockedRoads: scenario.blockedRoads,
        swarmResult,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function resetSimulation(_req, res) {
  if (isFirestoreActive()) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'FIRESTORE_ACTIVE',
        message: 'Simulation reset is disabled while connected to live Cloud Firestore.',
      },
    });
  }

  resetMemoryStore();
  return res.status(200).json({
    success: true,
    storageMode: 'simulation',
    message: 'Simulation state reset to clean baseline.',
  });
}
