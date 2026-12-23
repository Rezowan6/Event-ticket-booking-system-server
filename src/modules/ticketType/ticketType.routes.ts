import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { ticketTypeController } from './ticketType.controller.js';
import {
  createTicketTypeBodySchema,
  eventIdParamsSchema,
  ticketTypeIdParamsSchema,
  updateTicketTypeBodySchema,
} from './ticketType.validation.js';

const ticketTypeRoutes = Router();

ticketTypeRoutes.get(
  '/events/:eventId/ticket-types',
  validate({ params: eventIdParamsSchema }),
  asyncHandler(ticketTypeController.listPublicByEvent),
);

ticketTypeRoutes.get(
  '/organizer/events/:eventId/ticket-types',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema }),
  asyncHandler(ticketTypeController.listOrganizerByEvent),
);

ticketTypeRoutes.post(
  '/events/:eventId/ticket-types',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: eventIdParamsSchema, body: createTicketTypeBodySchema }),
  asyncHandler(ticketTypeController.create),
);

ticketTypeRoutes.patch(
  '/ticket-types/:ticketTypeId',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: ticketTypeIdParamsSchema, body: updateTicketTypeBodySchema }),
  asyncHandler(ticketTypeController.update),
);

ticketTypeRoutes.delete(
  '/ticket-types/:ticketTypeId',
  authenticate,
  authorize(UserRole.ORGANIZER),
  validate({ params: ticketTypeIdParamsSchema }),
  asyncHandler(ticketTypeController.delete),
);

export { ticketTypeRoutes };
