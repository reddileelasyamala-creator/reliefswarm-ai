import {
  createUserAccount,
  sanitizeUser,
  updateUserAccount,
} from '../services/authService.js';
import { COLLECTIONS } from '../services/firestoreService.js';
import { getStorageMode, listRecords } from '../services/dataStore.js';

export async function listUsers(_req, res, next) {
  try {
    const users = await listRecords(COLLECTIONS.USERS);
    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: users.map(sanitizeUser),
    });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req, res, next) {
  try {
    const user = await createUserAccount(req.body);
    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req, res, next) {
  try {
    const user = await updateUserAccount(req.params.id, req.body);
    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: user,
    });
  } catch (err) {
    next(err);
  }
}
