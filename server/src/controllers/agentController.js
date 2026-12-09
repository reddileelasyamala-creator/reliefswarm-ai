import { getCoordinatorAgent, getRegisteredAgents } from '../agents/index.js';
import { COLLECTIONS } from '../services/firestoreService.js';
import { getStorageMode, listRecords } from '../services/dataStore.js';

export async function listAgents(_req, res, next) {
  try {
    const [logs, cycles] = await Promise.all([
      listRecords(COLLECTIONS.AGENT_LOGS),
      listRecords(COLLECTIONS.SWARM_CYCLES),
    ]);
    const agents = getRegisteredAgents().map((agent) => agent.getMetadata());

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      count: agents.length,
      data: agents,
      logs: logs.slice(0, 25),
      cycles: cycles.slice(0, 10).map(({ result: _r, ...c }) => c),
    });
  } catch (err) {
    next(err);
  }
}

export async function listAgentLogs(_req, res, next) {
  try {
    const logs = await listRecords(COLLECTIONS.AGENT_LOGS);
    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: logs,
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerCoordination(req, res, next) {
  try {
    const { disasterId, idempotencyKey } = req.body || {};
    const headerKey = req.headers['idempotency-key'];
    const coordinator = getCoordinatorAgent();
    const result = await coordinator.execute({
      disasterId,
      idempotencyKey: idempotencyKey || headerKey || null,
      actorId: req.user?.id || 'system',
    });

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
