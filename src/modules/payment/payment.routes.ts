import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { paymentController } from './payment.controller.js';
import { paymentListQuerySchema } from './payment.validation.js';
import { paymentAdminController } from './payment.admin.controller.js';
import {
  adminBookingIdParamsSchema,
  adminPaymentListQuerySchema,
  adminRefundBodySchema,
} from './payment.admin.validation.js';

const paymentRoutes = Router();
const adminPaymentRoutes = Router();

paymentRoutes.get(
  '/payments/me',
  authenticate,
  authorize(UserRole.ATTENDEE),
  validate({ query: paymentListQuerySchema }),
  asyncHandler(paymentController.listMine),
);

adminPaymentRoutes.use(authenticate, authorize(UserRole.ADMIN));

adminPaymentRoutes.get(
  '/admin/payments',
  validate({ query: adminPaymentListQuerySchema }),
  asyncHandler(paymentAdminController.listPayments),
);

adminPaymentRoutes.get(
  '/admin/bookings/:bookingId/payment-review',
  validate({ params: adminBookingIdParamsSchema }),
  asyncHandler(paymentAdminController.getPaymentReviewBooking),
);

adminPaymentRoutes.post(
  '/admin/bookings/:bookingId/refund',
  validate({ params: adminBookingIdParamsSchema, body: adminRefundBodySchema }),
  asyncHandler(paymentAdminController.requestFullRefund),
);

export { paymentRoutes, adminPaymentRoutes };
