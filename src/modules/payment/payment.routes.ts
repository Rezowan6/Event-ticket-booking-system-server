import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { paymentController } from './payment.controller.js';
import { checkoutReturnQuerySchema, paymentListQuerySchema } from './payment.validation.js';
import { paymentAdminController } from './payment.admin.controller.js';
import {
  adminBookingIdParamsSchema,
  adminPaymentListQuerySchema,
  adminRefundBodySchema,
} from './payment.admin.validation.js';

const paymentRoutes = Router();

const adminPaymentRoutes = Router();

// Public route: Stripe session verification.
// No login required, but the server verifies the real Stripe session.
paymentRoutes.get(
  '/payments/checkout-return',
  validate({
    query: checkoutReturnQuerySchema,
  }),
  asyncHandler(paymentController.getCheckoutReturn),
);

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
