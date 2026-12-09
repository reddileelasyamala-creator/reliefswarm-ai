import {
  bootstrapInitialAdmin,
  issueDemoSessionToken,
  loginWithPassword,
} from '../services/authService.js';
import { getStorageMode } from '../services/dataStore.js';

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const result = await loginWithPassword({ email, password });

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function bootstrapAdmin(req, res, next) {
  try {
    const { email, password, displayName, bootstrapToken } = req.body;
    const result = await bootstrapInitialAdmin({
      email,
      password,
      displayName,
      bootstrapToken,
    });

    res.status(201).json({
      success: true,
      storageMode: getStorageMode(),
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export function createDemoSession(req, res, next) {
  try {
    const { role = 'VIEWER' } = req.body || {};
    const result = issueDemoSessionToken(role);

    res.status(200).json({
      success: true,
      storageMode: getStorageMode(),
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export function getSession(req, res) {
  res.status(200).json({
    success: true,
    storageMode: getStorageMode(),
    data: {
      user: req.user,
    },
  });
}
