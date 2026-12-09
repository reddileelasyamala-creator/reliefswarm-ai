import { Router } from 'express';
import {
  listFleet,
  registerVehicle,
  updateVehicle,
} from '../controllers/fleetController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest);

router.get('/', listFleet);

router.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      callSign: { required: true, type: 'string', minLength: 2, maxLength: 40 },
      vehicleType: {
        required: true,
        type: 'string',
        enum: ['truck', 'van', 'ambulance', 'boat', 'drone', 'helicopter'],
      },
      capacityKg: { required: true, type: 'number', min: 1 },
    },
  }),
  registerVehicle
);

router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      status: {
        required: false,
        type: 'string',
        enum: ['available', 'assigned', 'en-route', 'maintenance', 'offline'],
      },
    },
  }),
  updateVehicle
);

export default router;
