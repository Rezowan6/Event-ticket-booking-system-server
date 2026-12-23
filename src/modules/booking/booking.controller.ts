import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { bookingService } from './booking.service.js';
import type {
  CreateBookingBody,
  BookingIdParams,
  BookingListQueryParams,
  BookingManagementListQueryParams,
  OrganizerEventIdParams,
} from './booking.validation.js';

export class BookingController {
  create = async (req: Request, res: Response): Promise<void> => {
    const result = await bookingService.createBooking(
      req.user!.id,
      req.get('Idempotency-Key'),
      req.body as CreateBookingBody,
    );

    const booking = result.booking;
    sendResponse({
      res,
      statusCode: result.replayed ? 200 : 201,
      message: result.replayed
        ? 'Existing booking returned'
        : 'Booking created and Stripe Checkout is ready',
      data: {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
        holdExpiresAt: result.checkoutExpiresAt,
        checkoutUrl: result.checkoutUrl,
        totalAmount: booking.totalAmount,
        currency: booking.currency,
        items: booking.items,
        payments: booking.payments,
      },
    });
  };

  listMine = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as BookingListQueryParams;
    const result = await bookingService.listMyBookings(req.user!.id, query);

    sendResponse({
      res,
      message: 'Bookings fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  listAdmin = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as BookingManagementListQueryParams;
    const result = await bookingService.listAdminBookings(query);

    sendResponse({
      res,
      message: 'Admin bookings fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  listForOrganizerEvent = async (req: Request, res: Response): Promise<void> => {
    const { eventId } = req.params as unknown as OrganizerEventIdParams;
    const query = req.query as unknown as BookingManagementListQueryParams;
    const result = await bookingService.listOrganizerEventBookings(eventId, req.user!.id, query);

    sendResponse({
      res,
      message: 'Event bookings fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  getMine = async (req: Request, res: Response): Promise<void> => {
    const { bookingId } = req.params as unknown as BookingIdParams;
    const booking = await bookingService.getMyBooking(bookingId, req.user!.id);

    sendResponse({
      res,
      message: 'Booking fetched successfully',
      data: booking,
    });
  };

  cancelMine = async (req: Request, res: Response): Promise<void> => {
    const { bookingId } = req.params as unknown as BookingIdParams;
    const booking = await bookingService.cancelMyBooking(bookingId, req.user!.id);

    sendResponse({
      res,
      message:
        booking.status === 'EXPIRED' ? 'Booking hold expired' : 'Booking cancelled successfully',
      data: booking,
    });
  };
}

export const bookingController = new BookingController();
