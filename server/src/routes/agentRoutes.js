import { Router } from 'express';
import {
  listAgentLogs,
  listAgents,
  triggerCoordination,
} from '../controllers/agentController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

const swarmLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'swarm-coordinate',
});

router.use(authenticateRequest);

router.get('/', listAgents);
router.get('/logs', listAgentLogs);
router.post(
  '/coordinate',
  swarmLimiter,
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      disasterId: { required: false, type: 'string' },
      idempotencyKey: { required: false, type: 'string' },
    },
  }),
  triggerCoordination
);

export default router;
