import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { ticketTypeService } from './ticketType.service.js';
import type { CreateTicketTypeBody, UpdateTicketTypeBody } from './ticketType.validation.js';

export class TicketTypeController {
  listPublicByEvent = async (req: Request, res: Response): Promise<void> => {
    const eventId = req.params.eventId as string;
    const data = await ticketTypeService.listPublicByEvent(eventId);
    sendResponse({ res, message: 'Ticket types fetched successfully', data });
  };

  listOrganizerByEvent = async (req: Request, res: Response): Promise<void> => {
    const eventId = req.params.eventId as string;
    const data = await ticketTypeService.listOrganizerByEvent(eventId, req.user!.id);
    sendResponse({ res, message: 'Organizer ticket types fetched successfully', data });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const ticketType = await ticketTypeService.create(
      req.params.eventId as string,
      req.user!.id,
      req.body as CreateTicketTypeBody,
    );
    sendResponse({
      res,
      statusCode: 201,
      message: 'Ticket type created successfully',
      data: ticketType,
    });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const ticketType = await ticketTypeService.update(
      req.params.ticketTypeId as string,
      req.user!.id,
      req.body as UpdateTicketTypeBody,
    );
    sendResponse({ res, message: 'Ticket type updated successfully', data: ticketType });
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const result = await ticketTypeService.delete(req.params.ticketTypeId as string, req.user!.id);
    sendResponse({
      res,
      message: result.deactivated
        ? 'Ticket type deactivated successfully'
        : 'Ticket type deleted successfully',
      data: result,
    });
  };
}

export const ticketTypeController = new TicketTypeController();
