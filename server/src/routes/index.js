import { Router } from 'express';
import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import healthRoutes from './healthRoutes.js';
import overviewRoutes from './overviewRoutes.js';
import disasterRoutes from './disasterRoutes.js';
import requestRoutes from './requestRoutes.js';
import inventoryRoutes from './inventoryRoutes.js';
import fleetRoutes from './fleetRoutes.js';
import routeRoutes from './routeRoutes.js';
import deliveryRoutes from './deliveryRoutes.js';
import agentRoutes from './agentRoutes.js';
import simulationRoutes from './simulationRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/overview', overviewRoutes);
router.use('/disasters', disasterRoutes);
router.use('/requests', requestRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/fleet', fleetRoutes);
router.use('/routes', routeRoutes);
router.use('/deliveries', deliveryRoutes);
router.use('/agents', agentRoutes);
router.use('/simulation', simulationRoutes);

export default router;
