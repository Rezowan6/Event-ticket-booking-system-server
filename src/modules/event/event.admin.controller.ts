import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { eventAdminService } from './event.admin.service.js';
import type { AdminEventListQuery } from './event.admin.validation.js';

export class EventAdminController {
  listEvents = async (req: Request, res: Response): Promise<void> => {
    const result = await eventAdminService.listEvents(
      req.query as unknown as AdminEventListQuery,
    );

    sendResponse({
      res,
      message: 'Admin events fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };
}

export const eventAdminController = new EventAdminController();
