import { Router } from 'express';
import {
  bootstrapAdmin,
  createDemoSession,
  getSession,
  login,
} from '../controllers/authController.js';
import { authenticateRequest } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please try again shortly.',
});

router.post(
  '/login',
  authLimiter,
  validateRequest({
    body: {
      email: { required: true, type: 'string', minLength: 3, maxLength: 160 },
      password: { required: true, type: 'string', minLength: 1, maxLength: 200 },
    },
  }),
  login
);

router.post(
  '/bootstrap-admin',
  authLimiter,
  validateRequest({
    body: {
      email: { required: true, type: 'string', minLength: 3, maxLength: 160 },
      password: { required: true, type: 'string', minLength: 8, maxLength: 200 },
      bootstrapToken: { required: true, type: 'string', minLength: 4 },
    },
  }),
  bootstrapAdmin
);

router.post(
  '/demo',
  authLimiter,
  validateRequest({
    body: {
      role: { required: false, type: 'string', enum: ['VIEWER', 'OPERATOR', 'ADMIN', 'viewer', 'operator', 'admin'] },
    },
  }),
  createDemoSession
);

router.get('/me', authenticateRequest, getSession);

export default router;
