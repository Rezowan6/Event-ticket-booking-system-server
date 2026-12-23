import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { bookingController } from './booking.controller.js';
import {
  bookingIdParamsSchema,
  adminBookingListQuerySchema,
  bookingListQuerySchema,
  createBookingBodySchema,
  organizerEventBookingListQuerySchema,
  organizerEventIdParamsSchema,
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
  '/organizer/events/:eventId/bookings',
  authorize(UserRole.ORGANIZER),
  validate({
    params: organizerEventIdParamsSchema,
    query: organizerEventBookingListQuerySchema,
  }),
  asyncHandler(bookingController.listForOrganizerEvent),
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
  '/',
  validate({ query: adminBookingListQuerySchema }),
  asyncHandler(bookingController.listAdmin),
);

export { bookingRoutes, adminBookingRoutes };
