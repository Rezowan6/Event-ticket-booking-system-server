import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { ticketService } from './ticket.service.js';
import type { CheckInBody, TicketListQueryParams } from './ticket.validation.js';

export class TicketController {
  listMine = async (req: Request, res: Response): Promise<void> => {
    const result = await ticketService.listMyTickets(
      req.user!.id,
      req.query as unknown as TicketListQueryParams,
    );
    sendResponse({
      res,
      message: 'Tickets fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  getMine = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.getMyTicket(req.params.ticketId as string, req.user!.id);
    sendResponse({ res, message: 'Ticket fetched successfully', data: ticket });
  };

  listForEvent = async (req: Request, res: Response): Promise<void> => {
    const result = await ticketService.listEventTickets(
      req.params.eventId as string,
      req.user!.id,
      req.user!.role,
      req.query as unknown as TicketListQueryParams,
    );
    sendResponse({
      res,
      message: 'Event tickets fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  checkIn = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.checkInTicket(
      req.params.eventId as string,
      req.user!.id,
      (req.body as CheckInBody).ticketCode,
    );
    sendResponse({ res, message: 'Ticket checked in successfully', data: ticket });
  };
}

export const ticketController = new TicketController();
