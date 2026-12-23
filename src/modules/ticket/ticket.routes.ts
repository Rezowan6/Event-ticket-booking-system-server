import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { ticketController } from './ticket.controller.js';
import {
  checkInBodySchema,
  eventIdParamsSchema,
  ticketIdParamsSchema,
  ticketListQuerySchema,
} from './ticket.validation.js';

const ticketRoutes = Router();

ticketRoutes.use(authenticate);

ticketRoutes.get(
  '/tickets/me',
  authorize(UserRole.ATTENDEE),
  validate({ query: ticketListQuerySchema }),
  asyncHandler(ticketController.listMine),
);

ticketRoutes.get(
  '/tickets/:ticketId',
  authorize(UserRole.ATTENDEE),
  validate({ params: ticketIdParamsSchema }),
  asyncHandler(ticketController.getMine),
);

ticketRoutes.get(
  '/events/:eventId/tickets',
  authorize(UserRole.ORGANIZER, UserRole.ADMIN),
  validate({ params: eventIdParamsSchema, query: ticketListQuerySchema }),
  asyncHandler(ticketController.listForEvent),
);

ticketRoutes.post(
  '/events/:eventId/check-in',
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema, body: checkInBodySchema }),
  asyncHandler(ticketController.checkIn),
);

export { ticketRoutes };
