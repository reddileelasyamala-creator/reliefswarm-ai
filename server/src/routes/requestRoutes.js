import { Router } from 'express';
import {
  createRequest,
  listRequests,
  updateRequestStatus,
} from '../controllers/requestController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest);

router.get('/', listRequests);

router.post(
  '/',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      areaId: { required: true, type: 'string', minLength: 2 },
      urgency: {
        required: true,
        type: 'string',
        enum: ['low', 'medium', 'high', 'critical'],
      },
      items: { required: true, type: 'array' },
    },
  }),
  createRequest
);

router.patch(
  '/:id/status',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      status: {
        required: true,
        type: 'string',
        enum: ['pending', 'assessed', 'allocated', 'in-transit', 'fulfilled', 'cancelled'],
      },
    },
  }),
  updateRequestStatus
);

export default router;
