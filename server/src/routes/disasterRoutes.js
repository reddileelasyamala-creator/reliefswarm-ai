import { Router } from 'express';
import {
  addAffectedArea,
  createDisaster,
  listDisasters,
  updateDisaster,
} from '../controllers/disasterController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest);

router.get('/', listDisasters);

router.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      title: { required: true, type: 'string', minLength: 3, maxLength: 160 },
      type: {
        required: true,
        type: 'string',
        enum: ['flood', 'earthquake', 'cyclone', 'wildfire', 'landslide', 'other'],
      },
      severity: {
        required: true,
        type: 'string',
        enum: ['low', 'moderate', 'high', 'critical'],
      },
      status: {
        required: false,
        type: 'string',
        enum: ['monitoring', 'active', 'contained', 'resolved'],
      },
    },
  }),
  createDisaster
);

router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      severity: {
        required: false,
        type: 'string',
        enum: ['low', 'moderate', 'high', 'critical'],
      },
      status: {
        required: false,
        type: 'string',
        enum: ['monitoring', 'active', 'contained', 'resolved'],
      },
    },
  }),
  updateDisaster
);

router.post(
  '/:id/areas',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      name: { required: true, type: 'string', minLength: 2, maxLength: 140 },
      estimatedPopulation: { required: true, type: 'number', min: 1 },
      accessibilityStatus: {
        required: false,
        type: 'string',
        enum: ['accessible', 'restricted', 'cut-off'],
      },
    },
  }),
  addAffectedArea
);

export default router;
