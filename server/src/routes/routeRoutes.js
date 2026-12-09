import { Router } from 'express';
import {
  listRoutes,
  planRoute,
  reportBlockedRoad,
} from '../controllers/routeController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest);

router.get('/', listRoutes);

router.post(
  '/plan',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      originDepotId: { required: true, type: 'string', minLength: 2 },
      destinationAreaId: { required: true, type: 'string', minLength: 2 },
    },
  }),
  planRoute
);

router.post(
  '/blocked-roads',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      name: { required: true, type: 'string', minLength: 2, maxLength: 140 },
      reason: { required: true, type: 'string', minLength: 3, maxLength: 240 },
    },
  }),
  reportBlockedRoad
);

export default router;
