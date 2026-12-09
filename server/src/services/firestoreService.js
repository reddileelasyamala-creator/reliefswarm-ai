import { getFirestoreDb, getFirebaseStatus } from '../config/firebase.js';

/**
 * Canonical Firestore collection names matching docs/DATABASE.md
 */
export const COLLECTIONS = Object.freeze({
  DISASTERS: 'disasters',
  AFFECTED_AREAS: 'affectedAreas',
  RELIEF_REQUESTS: 'reliefRequests',
  INVENTORY: 'inventory',
  INVENTORY_AUDIT_LOGS: 'inventoryAuditLogs',
  VEHICLES: 'vehicles',
  DELIVERIES: 'deliveries',
  AGENT_LOGS: 'agentLogs',
  SWARM_CYCLES: 'swarmCycles',
  IDEMPOTENCY_KEYS: 'idempotencyKeys',
  ROUTES: 'routes',
  BLOCKED_ROADS: 'blockedRoads',
  USERS: 'users',
});

export function getDatabaseHealth() {
  return getFirebaseStatus();
}

export function getCollectionRef(collectionName) {
  const db = getFirestoreDb();
  if (!db) {
    return null;
  }
  return db.collection(collectionName);
}

export function isFirestoreActive() {
  return Boolean(getFirestoreDb());
}
