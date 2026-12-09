import { Router } from 'express';
import {
  adjustInventoryItem,
  createInventoryItem,
  listInventory,
} from '../controllers/inventoryController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest);

router.get('/', listInventory);

router.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      itemName: { required: true, type: 'string', minLength: 2, maxLength: 120 },
      category: {
        required: true,
        type: 'string',
        enum: ['food', 'water', 'medicine', 'medical', 'emergency_kits', 'shelter', 'power', 'other'],
      },
      quantityAvailable: { required: true, type: 'number', min: 0 },
    },
  }),
  createInventoryItem
);

router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateRequest({
    body: {
      addQuantity: { required: false, type: 'number' },
      quantityAvailable: { required: false, type: 'number', min: 0 },
      totalStock: { required: false, type: 'number', min: 0 },
      reorderThreshold: { required: false, type: 'number', min: 0 },
    },
  }),
  adjustInventoryItem
);

export default router;
