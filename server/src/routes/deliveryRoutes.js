import { Router } from 'express';
import {
  approveDelivery,
  createDelivery,
  listDeliveries,
  rejectDelivery,
  updateDeliveryStatus,
} from '../controllers/deliveryController.js';
import {
  authenticateRequest,
  requireDispatchApprovalAuthority,
  requireRole,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

const approvalLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 40,
  keyPrefix: 'delivery-approval',
});

router.use(authenticateRequest);

router.get('/', listDeliveries);

router.post(
  '/',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      requestId: { required: true, type: 'string', minLength: 2 },
      vehicleId: { required: true, type: 'string', minLength: 2 },
      manifest: { required: true, type: 'array' },
    },
  }),
  createDelivery
);

router.post('/:id/approve', approvalLimiter, requireDispatchApprovalAuthority, approveDelivery);
router.post('/:id/reject', approvalLimiter, requireDispatchApprovalAuthority, rejectDelivery);

router.patch(
  '/:id/status',
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validateRequest({
    body: {
      status: {
        required: true,
        type: 'string',
        enum: ['assigned', 'in_transit', 'delivered'],
      },
    },
  }),
  updateDeliveryStatus
);

export default router;
