import { env } from '../../configs/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import {
  createBookingRequestHash,
  generateBookingCode,
  getBookingHoldExpiresAt,
  isBookingHoldExpired,
} from './booking.policy.js';
import { bookingRepository, type CreateBookingRepositoryResult } from './booking.repository.js';
import type {
  BookingListQuery,
  BookingManagementListQuery,
  CreateBookingInput,
} from './booking.interface.js';
import { idempotencyKeySchema } from './booking.validation.js';
import { paymentService } from '../payment/payment.service.js';

export class BookingService {
  async createBooking(
    buyerId: string,
    rawIdempotencyKey: string | undefined,
    input: CreateBookingInput,
  ) {
    const keyResult = idempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!keyResult.success) {
      throw ApiError.validation('A valid Idempotency-Key header is required', [
        { field: 'Idempotency-Key', message: keyResult.error.issues[0]?.message ?? 'Invalid key' },
      ]);
    }

    const totalQuantity = input.items.reduce((sum, item) => sum + item.quantity, 0);
    if (!Number.isSafeInteger(totalQuantity) || totalQuantity > env.MAX_TICKETS_PER_BOOKING) {
      throw ApiError.validation(
        `A booking cannot contain more than ${env.MAX_TICKETS_PER_BOOKING} tickets`,
      );
    }

    paymentService.assertConfigured();

    const now = new Date();
    let result: CreateBookingRepositoryResult;
    try {
      result = await bookingRepository.createHold({
        buyerId,
        idempotencyKey: keyResult.data,
        requestHash: createBookingRequestHash(input.items),
        bookingCode: generateBookingCode(),
        holdExpiresAt: getBookingHoldExpiresAt(now, env.BOOKING_HOLD_MINUTES),
        now,
        items: input.items,
      });
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.conflict('Booking inventory changed concurrently. Please retry');
      }
      throw error;
    }

    if (result.kind === 'BUYER_NOT_FOUND' || result.kind === 'BUYER_NOT_ACTIVE') {
      throw ApiError.unauthorized('Active attendee account required');
    }
    if (result.kind === 'NOT_ATTENDEE') {
      throw ApiError.forbidden('Only attendees can create bookings');
    }
    if (result.kind === 'IDEMPOTENCY_CONFLICT') {
      throw ApiError.conflict(
        'This Idempotency-Key was already used with a different booking request',
        'IDEMPOTENCY_CONFLICT',
      );
    }
    if (result.kind === 'TICKET_TYPE_NOT_FOUND') {
      throw ApiError.notFound('One or more ticket types were not found');
    }
    if (result.kind === 'EVENT_UNAVAILABLE') {
      throw ApiError.conflict('The event is not available for booking');
    }
    if (result.kind === 'TICKET_TYPE_UNAVAILABLE') {
      throw ApiError.conflict('One or more ticket types are not currently available');
    }
    if (result.kind === 'INSUFFICIENT_INVENTORY') {
      throw ApiError.conflict('Not enough tickets are available', 'INSUFFICIENT_INVENTORY');
    }
    if (result.kind === 'INVALID_PRICE_TOTAL') {
      throw ApiError.domain('Booking total exceeds the supported monetary range');
    }

    let booking = result.booking;
    if (booking.status === 'PENDING_PAYMENT' && isBookingHoldExpired(booking.holdExpiresAt, now)) {
      await bookingRepository.expirePendingBooking(booking.id, now);
      const refreshed = await bookingRepository.findMyBooking(booking.id, buyerId);
      if (refreshed) booking = refreshed;
    }

    if (booking.status !== 'PENDING_PAYMENT') {
      throw ApiError.conflict('Booking is no longer available for payment');
    }

    const checkout = await paymentService.createCheckoutForBooking(booking.id, buyerId);

    return {
      booking,
      checkoutUrl: checkout.checkoutUrl,
      checkoutExpiresAt: checkout.checkoutExpiresAt,
      replayed: result.kind === 'REPLAYED',
    };
  }

  async listMyBookings(buyerId: string, query: BookingListQuery) {
    return bookingRepository.listMyBookings(buyerId, query);
  }

  listAdminBookings(query: BookingManagementListQuery) {
    return bookingRepository.listAdminBookings(query);
  }

  async listOrganizerEventBookings(
    eventId: string,
    organizerId: string,
    query: BookingManagementListQuery,
  ) {
    const result = await bookingRepository.listOrganizerEventBookings(eventId, organizerId, query);
    if (!result) throw ApiError.notFound('Event not found');
    return result;
  }

  async getMyBooking(bookingId: string, buyerId: string) {
    let booking = await bookingRepository.findMyBooking(bookingId, buyerId);
    if (!booking) throw ApiError.notFound('Booking not found');

    if (
      booking.status === 'PENDING_PAYMENT' &&
      isBookingHoldExpired(booking.holdExpiresAt, new Date())
    ) {
      await bookingRepository.expirePendingBooking(booking.id);
      booking = await bookingRepository.findMyBooking(bookingId, buyerId);
      if (!booking) throw ApiError.notFound('Booking not found');
    }

    return booking;
  }

  async cancelMyBooking(bookingId: string, buyerId: string) {
    return paymentService.cancelCheckoutForBooking(bookingId, buyerId);
  }

  expirePendingBookings(now = new Date(), batchSize = 100): Promise<number> {
    return bookingRepository.expirePendingBookings(now, batchSize);
  }
}

export const bookingService = new BookingService();
