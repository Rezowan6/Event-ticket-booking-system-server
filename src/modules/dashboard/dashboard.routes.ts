import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { dashboardController } from './dashboard.controller.js';

const dashboardRoutes = Router();

dashboardRoutes.get('/me', authenticate, asyncHandler(dashboardController.getMine));

export { dashboardRoutes };
