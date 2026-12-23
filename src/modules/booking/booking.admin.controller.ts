import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { bookingAdminService } from './booking.admin.service.js';
import type { AdminBookingListQuery } from './booking.admin.validation.js';

export class BookingAdminController {
  listBookings = async (req: Request, res: Response): Promise<void> => {
    const result = await bookingAdminService.listBookings(
      req.query as unknown as AdminBookingListQuery,
    );

    sendResponse({
      res,
      message: 'Admin bookings fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };
}

export const bookingAdminController = new BookingAdminController();
