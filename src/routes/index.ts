import { Router } from 'express';
import { healthRoutes } from '../modules/health/health.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);

// Feature modules mounted in later phases:
// apiRouter.use('/auth', authRoutes);
// apiRouter.use('/events', eventRoutes);

export { apiRouter };
