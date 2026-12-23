import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { eventController } from './event.controller.js';
import { eventAdminController } from './event.admin.controller.js';
import { adminEventListQuerySchema } from './event.admin.validation.js';
import {
  createEventBodySchema,
  eventIdParamsSchema,
  organizerEventListQuerySchema,
  publicEventListQuerySchema,
  updateEventBodySchema,
} from './event.validation.js';

const eventRoutes = Router();
const adminEventRoutes = Router();

// Public discovery routes are registered before parameterized detail routes.
eventRoutes.get(
  '/events',
  validate({ query: publicEventListQuerySchema }),
  asyncHandler(eventController.listPublicEvents),
);
eventRoutes.get(
  '/events/:eventId',
  validate({ params: eventIdParamsSchema }),
  asyncHandler(eventController.getPublicEvent),
);

// Organizer-owned event management.
eventRoutes.get(
  '/organizer/events',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ query: organizerEventListQuerySchema }),
  asyncHandler(eventController.listOrganizerEvents),
);
eventRoutes.get(
  '/organizer/events/:eventId',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema }),
  asyncHandler(eventController.getOrganizerEvent),
);
eventRoutes.post(
  '/events',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ body: createEventBodySchema }),
  asyncHandler(eventController.createEvent),
);
eventRoutes.patch(
  '/events/:eventId',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema, body: updateEventBodySchema }),
  asyncHandler(eventController.updateEvent),
);
eventRoutes.post(
  '/events/:eventId/publish',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema }),
  asyncHandler(eventController.publishEvent),
);
eventRoutes.post(
  '/events/:eventId/cancel',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema }),
  asyncHandler(eventController.cancelEvent),
);
eventRoutes.delete(
  '/events/:eventId',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema }),
  asyncHandler(eventController.deleteEvent),
);

// Platform-wide read-only event view.
adminEventRoutes.use(authenticate, authorize(UserRole.ADMIN));
adminEventRoutes.get(
  '/admin/events',
  validate({ query: adminEventListQuerySchema }),
  asyncHandler(eventAdminController.listEvents),
);

export { eventRoutes, adminEventRoutes };
