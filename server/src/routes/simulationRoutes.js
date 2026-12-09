import { Router } from 'express';
import {
  resetSimulation,
  simulateFloodEmergency,
} from '../controllers/simulationController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { ROLES } from '../services/authService.js';

const router = Router();

const simulationLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'simulation',
});

router.use(authenticateRequest, requireRole(ROLES.ADMIN), simulationLimiter);

router.post('/flood', simulateFloodEmergency);
router.post('/reset', resetSimulation);

export default router;
