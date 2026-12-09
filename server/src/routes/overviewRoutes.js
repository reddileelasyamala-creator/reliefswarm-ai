import { Router } from 'express';
import { getOverview } from '../controllers/overviewController.js';
import { authenticateRequest } from '../middleware/auth.js';

const router = Router();
router.get('/', authenticateRequest, getOverview);

export default router;
