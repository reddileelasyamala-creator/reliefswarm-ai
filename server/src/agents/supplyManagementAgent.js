import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';
import { normalizeCategory, normalizeInventoryRecord } from '../services/inventoryService.js';

export class SupplyManagementAgent extends BaseAgent {
  constructor() {
    super({
      id: 'supply-management',
      name: 'Supply Management Agent',
      role: 'Warehouse Stock Matching & Reservation',
      description:
        'Deterministically matches prioritized relief demands against warehouse stock and detects shortages.',
      subscriptions: ['needs.prioritized', 'inventory.updated'],
      publishes: ['supply.reserved', 'supply.shortage'],
    });
  }

  /**
   * Pure deterministic stock matching—never delegates inventory math to an LLM.
   */
  async execute({ prioritizedRequests = [], inventory = [] }, { executionId } = {}) {
    const workingInventory = inventory.map(normalizeInventoryRecord);
    const allocations = [];
    const shortages = [];

    for (const request of prioritizedRequests) {
      const manifest = [];
      let primaryDepotId = null;
      let primaryDepotName = null;
      let primaryDepotLocation = null;

      for (const reqItem of request.items || []) {
        let remainingNeed = Number(reqItem.quantity || 0);
        if (remainingNeed <= 0) continue;

        const targetCategory = normalizeCategory(reqItem.category);
        const matchingStock = workingInventory.filter(
          (inv) =>
            inv.quantityAvailable > 0 &&
            (inv.category === targetCategory ||
              inv.itemName.toLowerCase() === String(reqItem.itemName || '').toLowerCase())
        );

        for (const stock of matchingStock) {
          if (remainingNeed <= 0) break;
          const allocateQty = Math.min(remainingNeed, stock.quantityAvailable);
          if (allocateQty > 0) {
            stock.quantityReserved += allocateQty;
            stock.quantityAvailable = stock.totalStock - stock.quantityReserved;
            remainingNeed -= allocateQty;

            if (!primaryDepotId) {
              primaryDepotId = stock.depotId;
              primaryDepotName = stock.depotName;
              primaryDepotLocation = stock.depotLocation;
            }

            manifest.push({
              inventoryId: stock.id,
              depotId: stock.depotId,
              depotName: stock.depotName,
              itemName: stock.itemName,
              category: stock.category,
              unit: stock.unit,
              quantity: allocateQty,
            });
          }
        }

        if (remainingNeed > 0) {
          shortages.push({
            requestId: request.requestId,
            areaName: request.areaName,
            category: targetCategory,
            itemName: reqItem.itemName,
            shortfallQuantity: remainingNeed,
          });
        }
      }

      if (manifest.length > 0) {
        allocations.push({
          requestId: request.requestId,
          areaId: request.areaId,
          areaName: request.areaName,
          priorityScore: request.priorityScore,
          originDepotId: primaryDepotId,
          originDepotName: primaryDepotName,
          originDepotLocation: primaryDepotLocation,
          manifest,
        });
      }
    }

    const lowStockAlerts = workingInventory
      .filter((item) => item.quantityAvailable <= item.reorderThreshold)
      .map((item) => ({
        inventoryId: item.id,
        itemName: item.itemName,
        quantityAvailable: item.quantityAvailable,
        reorderThreshold: item.reorderThreshold,
      }));

    const deterministicSummary =
      allocations.length > 0
        ? `Matched supplies for ${allocations.length} request(s) from warehouse inventory. Detected ${shortages.length} unmet item shortfall(s) and ${lowStockAlerts.length} low-stock alert(s).`
        : 'No matching inventory could be allocated for pending requests.';

    let aiResult = {
      mode: 'deterministic',
      reason: null,
      data: { advisoryNote: deterministicSummary },
    };

    if (allocations.length > 0 || shortages.length > 0 || lowStockAlerts.length > 0) {
      const prompt = [
        'You are the Supply Management Agent. Provide a concise 1-2 sentence logistics replenishment recommendation based strictly on these deterministic figures.',
        'Return strict JSON with key: advisoryNote (string).',
        `Metrics: ${JSON.stringify({
          allocatedRequests: allocations.length,
          shortages: shortages.slice(0, 5),
          lowStockAlerts: lowStockAlerts.slice(0, 5),
        })}`,
      ].join('\n');

      aiResult = await generateStructuredAnalysis({
        prompt,
        validate: (obj) => obj && typeof obj.advisoryNote === 'string' && obj.advisoryNote.length > 5,
        fallback: () => ({ advisoryNote: deterministicSummary }),
      });
    }

    const explanation =
      aiResult.mode === 'gemini-advisory'
        ? `${deterministicSummary} Advisory: ${aiResult.data.advisoryNote}`
        : deterministicSummary;

    this.recordExecution({
      executionId,
      summary: explanation,
      decisionMode: aiResult.mode,
      status: 'active',
    });

    return {
      status: 'completed',
      decisionMode: aiResult.mode,
      fallbackReason: aiResult.reason,
      explanation,
      input: { requestCount: prioritizedRequests.length, skuCount: inventory.length },
      output: {
        allocations,
        shortages,
        lowStockAlerts,
        advisoryNote: aiResult.data.advisoryNote,
      },
    };
  }
}
