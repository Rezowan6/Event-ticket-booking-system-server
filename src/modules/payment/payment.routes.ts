import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { paymentController } from './payment.controller.js';
import { paymentListQuerySchema } from './payment.validation.js';

const paymentRoutes = Router();

paymentRoutes.get(
  '/payments/me',
  authenticate,
  authorize(UserRole.ATTENDEE),
  validate({ query: paymentListQuerySchema }),
  asyncHandler(paymentController.listMine),
);

export { paymentRoutes };
