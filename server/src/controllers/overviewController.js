import { COLLECTIONS } from '../services/firestoreService.js';
import { getStorageMode, listRecords } from '../services/dataStore.js';
import { getInventorySummary } from '../services/inventoryService.js';
import { getRegisteredAgents } from '../agents/index.js';
import { DEPOTS } from '../services/simulationSeed.js';

export async function getOverview(_req, res, next) {
  try {
    const [
      disasters,
      affectedAreas,
      requests,
      inventorySummary,
      vehicles,
      deliveries,
      agentLogs,
      blockedRoads,
      swarmCycles,
    ] = await Promise.all([
      listRecords(COLLECTIONS.DISASTERS),
      listRecords(COLLECTIONS.AFFECTED_AREAS),
      listRecords(COLLECTIONS.RELIEF_REQUESTS),
      getInventorySummary(),
      listRecords(COLLECTIONS.VEHICLES),
      listRecords(COLLECTIONS.DELIVERIES),
      listRecords(COLLECTIONS.AGENT_LOGS),
      listRecords(COLLECTIONS.BLOCKED_ROADS),
      listRecords(COLLECTIONS.SWARM_CYCLES),
    ]);

    const activeDisasters = disasters.filter((d) => d.status === 'active' || d.status === 'monitoring');
    const totalAffectedPopulation = affectedAreas.reduce(
      (sum, area) => sum + Number(area.estimatedPopulation || 0),
      0
    );

    const vehicleStats = {
      total: vehicles.length,
      available: vehicles.filter((v) => v.status === 'available').length,
      assigned: vehicles.filter((v) => v.status === 'assigned').length,
      enRoute: vehicles.filter((v) => v.status === 'en-route').length,
      maintenance: vehicles.filter((v) => v.status === 'maintenance').length,
    };

    const deliveryStats = {
      total: deliveries.length,
      pendingApproval: deliveries.filter((d) => d.status === 'pending').length,
      approvedOrAssigned: deliveries.filter((d) => d.status === 'approved' || d.status === 'assigned').length,
      inTransit: deliveries.filter((d) => d.status === 'in_transit').length,
      delivered: deliveries.filter((d) => d.status === 'delivered').length,
    };

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: {
        stats: {
          activeDisastersCount: activeDisasters.length,
          totalDisastersCount: disasters.length,
          affectedAreasCount: affectedAreas.length,
          totalAffectedPopulation,
          openRequestsCount: requests.filter((r) => r.status !== 'fulfilled' && r.status !== 'cancelled').length,
          totalStockUnits: inventorySummary.totalStock,
          totalAvailableUnits: inventorySummary.totalAvailable,
          totalReservedUnits: inventorySummary.totalReserved,
          lowStockCount: inventorySummary.shortageAlerts.length,
          inventoryByCategory: inventorySummary.byCategory,
          inventoryByUnit: inventorySummary.byUnit,
          vehicleStats,
          deliveryStats,
        },
        activeDisasters,
        affectedAreas,
        blockedRoads,
        depots: DEPOTS,
        vehicles,
        agents: getRegisteredAgents().map((a) => a.getMetadata()),
        recentActivities: agentLogs.slice(0, 12),
        recentCycles: swarmCycles.slice(0, 5).map(({ result: _r, ...c }) => c),
      },
    });
  } catch (err) {
    next(err);
  }
}
