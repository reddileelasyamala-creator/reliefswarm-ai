import { Router } from 'express';
import { createUser, listUsers, updateUser } from '../controllers/userController.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../services/authService.js';

const router = Router();

router.use(authenticateRequest, requireRole(ROLES.ADMIN));

router.get('/', listUsers);

router.post(
  '/',
  validateRequest({
    body: {
      email: { required: true, type: 'string', minLength: 3, maxLength: 160 },
      password: { required: true, type: 'string', minLength: 8, maxLength: 200 },
      displayName: { required: false, type: 'string', minLength: 2, maxLength: 120 },
      role: { required: true, type: 'string', enum: ['ADMIN', 'OPERATOR', 'VIEWER'] },
    },
  }),
  createUser
);

router.patch(
  '/:id',
  validateRequest({
    body: {
      role: { required: false, type: 'string', enum: ['ADMIN', 'OPERATOR', 'VIEWER'] },
    },
  }),
  updateUser
);

export default router;
