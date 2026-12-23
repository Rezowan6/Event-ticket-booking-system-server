import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { bookingController } from './booking.controller.js';
import { bookingAdminController } from './booking.admin.controller.js';
import { adminBookingListQuerySchema } from './booking.admin.validation.js';
import {
  bookingIdParamsSchema,
  bookingListQuerySchema,
  createBookingBodySchema,
} from './booking.validation.js';

const bookingRoutes = Router();
const adminBookingRoutes = Router();

bookingRoutes.use(authenticate);
bookingRoutes.post(
  '/bookings/checkout',
  authorize(UserRole.ATTENDEE),
  validate({ body: createBookingBodySchema }),
  asyncHandler(bookingController.create),
);
bookingRoutes.get(
  '/bookings/me',
  validate({ query: bookingListQuerySchema }),
  asyncHandler(bookingController.listMine),
);
bookingRoutes.get(
  '/bookings/:bookingId',
  validate({ params: bookingIdParamsSchema }),
  asyncHandler(bookingController.getMine),
);
bookingRoutes.post(
  '/bookings/:bookingId/cancel',
  validate({ params: bookingIdParamsSchema }),
  asyncHandler(bookingController.cancelMine),
);

adminBookingRoutes.use(authenticate, authorize(UserRole.ADMIN));
adminBookingRoutes.get(
  '/admin/bookings',
  validate({ query: adminBookingListQuerySchema }),
  asyncHandler(bookingAdminController.listBookings),
);

export { bookingRoutes, adminBookingRoutes };
