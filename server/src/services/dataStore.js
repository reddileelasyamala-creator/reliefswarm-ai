import { getFirestoreDb } from '../config/firebase.js';
import { COLLECTIONS, getCollectionRef, isFirestoreActive } from './firestoreService.js';
import { createBaselineSimulationState } from './simulationSeed.js';
import { AppError } from '../middleware/errorHandler.js';

let memoryStore = createBaselineSimulationState();
let simulationMutex = Promise.resolve();

export function isPersistentDbRequired() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    process.env.REQUIRE_PERSISTENT_DB === 'true'
  );
}

export function assertPersistenceAvailable() {
  if (isPersistentDbRequired() && !isFirestoreActive()) {
    throw new AppError(
      'Cloud Firestore persistence is required in production, but Firebase Admin SDK is not configured.',
      503,
      'FIRESTORE_NOT_CONFIGURED'
    );
  }
}

export function getStorageMode() {
  if (isFirestoreActive()) return 'firestore';
  return isPersistentDbRequired() ? 'unconfigured' : 'simulation';
}

export function resetMemoryStore() {
  assertPersistenceAvailable();
  memoryStore = createBaselineSimulationState();
  return memoryStore;
}

function getCollectionKey(collectionName) {
  const validKeys = Object.values(COLLECTIONS);
  if (!validKeys.includes(collectionName)) {
    throw new Error(`Unsupported collection: ${collectionName}`);
  }
  return collectionName;
}

export function generateId(prefix = 'rec') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function listRecords(collectionName) {
  assertPersistenceAvailable();
  const key = getCollectionKey(collectionName);
  const colRef = getCollectionRef(key);

  if (colRef) {
    const snapshot = await colRef.get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }

  return (memoryStore[key] || []).map((item) => structuredClone(item));
}

export async function getRecordById(collectionName, id) {
  assertPersistenceAvailable();
  const key = getCollectionKey(collectionName);
  const colRef = getCollectionRef(key);

  if (colRef) {
    const doc = await colRef.doc(id).get();
    return doc.exists ? { id: doc.id, ...doc.data() } : null;
  }

  const found = (memoryStore[key] || []).find((item) => item.id === id);
  return found ? structuredClone(found) : null;
}

export async function createRecord(collectionName, record) {
  assertPersistenceAvailable();
  const key = getCollectionKey(collectionName);
  const id =
    record.id ||
    `${key.slice(0, 3).toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const payload = {
    ...record,
    id,
    isSimulated: record.isSimulated ?? !isFirestoreActive(),
  };

  const colRef = getCollectionRef(key);
  if (colRef) {
    await colRef.doc(id).set(payload);
    return payload;
  }

  if (!memoryStore[key]) {
    memoryStore[key] = [];
  }
  memoryStore[key].unshift(structuredClone(payload));
  return structuredClone(payload);
}

export async function updateRecord(collectionName, id, updates) {
  assertPersistenceAvailable();
  const key = getCollectionKey(collectionName);
  const colRef = getCollectionRef(key);

  if (colRef) {
    const docRef = colRef.doc(id);
    const existing = await docRef.get();
    if (!existing.exists) return null;
    const merged = { ...existing.data(), ...updates, id };
    await docRef.set(merged, { merge: true });
    return merged;
  }

  const list = memoryStore[key] || [];
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;

  list[index] = {
    ...list[index],
    ...updates,
    id,
  };
  return structuredClone(list[index]);
}

/**
 * Executes an atomic multi-document transaction:
 * - In Firestore mode: delegates directly to db.runTransaction().
 * - In Simulation mode: serializes via async mutex and rolls back memoryStore
 *   to a pre-transaction snapshot if any error is thrown.
 */
export async function runTransaction(work) {
  assertPersistenceAvailable();
  const db = getFirestoreDb();

  if (db) {
    return db.runTransaction(async (firestoreTx) => {
      const txContext = {
        mode: 'firestore',
        async get(collectionName, id) {
          const key = getCollectionKey(collectionName);
          const ref = db.collection(key).doc(id);
          const snap = await firestoreTx.get(ref);
          return snap.exists ? { id: snap.id, ...snap.data() } : null;
        },
        async list(collectionName) {
          const key = getCollectionKey(collectionName);
          const snap = await firestoreTx.get(db.collection(key));
          return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        },
        create(collectionName, record) {
          const key = getCollectionKey(collectionName);
          const id = record.id || generateId(key.slice(0, 3).toLowerCase());
          const payload = {
            ...record,
            id,
            isSimulated: record.isSimulated ?? false,
          };
          firestoreTx.set(db.collection(key).doc(id), payload);
          return payload;
        },
        update(collectionName, id, updates, existingDoc = null) {
          const key = getCollectionKey(collectionName);
          const ref = db.collection(key).doc(id);
          const merged = existingDoc ? { ...existingDoc, ...updates, id } : { ...updates, id };
          firestoreTx.set(ref, merged, { merge: true });
          return merged;
        },
      };

      return work(txContext);
    });
  }

  // Simulation mode serialized atomic transaction with rollback
  const runSerialized = async () => {
    const snapshot = structuredClone(memoryStore);
    try {
      const txContext = {
        mode: 'simulation',
        async get(collectionName, id) {
          const key = getCollectionKey(collectionName);
          const found = (memoryStore[key] || []).find((item) => item.id === id);
          return found ? structuredClone(found) : null;
        },
        async list(collectionName) {
          const key = getCollectionKey(collectionName);
          return (memoryStore[key] || []).map((item) => structuredClone(item));
        },
        create(collectionName, record) {
          const key = getCollectionKey(collectionName);
          const id = record.id || generateId(key.slice(0, 3).toLowerCase());
          const payload = {
            ...record,
            id,
            isSimulated: record.isSimulated ?? true,
          };
          if (!memoryStore[key]) {
            memoryStore[key] = [];
          }
          memoryStore[key].unshift(structuredClone(payload));
          return structuredClone(payload);
        },
        update(collectionName, id, updates) {
          const key = getCollectionKey(collectionName);
          const list = memoryStore[key] || [];
          const index = list.findIndex((item) => item.id === id);
          if (index === -1) return null;
          list[index] = {
            ...list[index],
            ...updates,
            id,
          };
          return structuredClone(list[index]);
        },
      };

      return await work(txContext);
    } catch (err) {
      memoryStore = snapshot;
      throw err;
    }
  };

  const resultPromise = simulationMutex.then(runSerialized, runSerialized);
  simulationMutex = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}
