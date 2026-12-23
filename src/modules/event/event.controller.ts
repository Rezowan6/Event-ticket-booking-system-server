import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { eventService } from './event.service.js';
import type {
  AdminEventListQueryParams,
  CreateEventBody,
  EventIdParams,
  OrganizerEventListQueryParams,
  PublicEventListQueryParams,
  UpdateEventBody,
} from './event.validation.js';

export class EventController {
  createEvent = async (req: Request, res: Response): Promise<void> => {
    const event = await eventService.createEvent(req.user!.id, req.body as CreateEventBody);

    sendResponse({
      res,
      statusCode: 201,
      message: 'Event created successfully',
      data: event,
    });
  };

  getPublicEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const event = await eventService.getPublicEvent(eventId);

    sendResponse({
      res,
      message: 'Event fetched successfully',
      data: event,
    });
  };

  listPublicEvents = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as PublicEventListQueryParams;
    const result = await eventService.listPublicEvents(query);

    sendResponse({
      res,
      message: 'Public events fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  listAdminEvents = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as AdminEventListQueryParams;
    const result = await eventService.listAdminEvents(query);

    sendResponse({
      res,
      message: 'Admin events fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  getOrganizerEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const event = await eventService.getOrganizerEvent(eventId, req.user!.id);

    sendResponse({
      res,
      message: 'Organizer event fetched successfully',
      data: event,
    });
  };

  listOrganizerEvents = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as OrganizerEventListQueryParams;
    const result = await eventService.listOrganizerEvents(req.user!.id, query);

    sendResponse({
      res,
      message: 'Organizer events fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  updateEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const event = await eventService.updateEvent(
      eventId,
      req.user!.id,
      req.body as UpdateEventBody,
    );

    sendResponse({
      res,
      message: 'Event updated successfully',
      data: event,
    });
  };

  publishEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const event = await eventService.publishEvent(eventId, req.user!.id);

    sendResponse({
      res,
      message: 'Event published successfully',
      data: event,
    });
  };

  cancelEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const event = await eventService.cancelEvent(eventId, req.user!.id);

    sendResponse({
      res,
      message: 'Event cancelled successfully',
      data: event,
    });
  };

  deleteEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as EventIdParams;
    const result = await eventService.deleteEvent(eventId, req.user!.id);

    sendResponse({
      res,
      message: 'Event deleted successfully',
      data: result,
    });
  };
}

export const eventController = new EventController();
