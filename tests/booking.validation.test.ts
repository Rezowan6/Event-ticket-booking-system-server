import { describe, expect, it } from 'vitest';
import {
  createBookingBodySchema,
  idempotencyKeySchema,
  bookingListQuerySchema,
} from '../src/modules/booking/booking.validation.js';

const validTicketTypeId = 'c1f8f7e6-2c52-4f6f-8a17-1c40e15b47c9';

describe('Booking validation - Phase 10', () => {
  it('accepts a valid booking request', () => {
    const result = createBookingBodySchema.safeParse({
      items: [{ ticketTypeId: validTicketTypeId, quantity: 2 }],
    });

    expect(result.success).toBe(true);
  });

  it('rejects duplicate ticket type IDs instead of silently combining quantities', () => {
    const result = createBookingBodySchema.safeParse({
      items: [
        { ticketTypeId: validTicketTypeId, quantity: 1 },
        { ticketTypeId: validTicketTypeId, quantity: 2 },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects client-controlled price and buyer fields', () => {
    const result = createBookingBodySchema.safeParse({
      items: [{ ticketTypeId: validTicketTypeId, quantity: 1 }],
      totalAmount: 1,
      buyerId: validTicketTypeId,
    });

    expect(result.success).toBe(false);
  });

  it('requires a bounded safe idempotency key', () => {
    expect(idempotencyKeySchema.safeParse('booking-request-123').success).toBe(true);
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('bad key with spaces').success).toBe(false);
  });

  it('applies bounded pagination defaults', () => {
    expect(bookingListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 10 });
    expect(bookingListQuerySchema.safeParse({ pageSize: 51 }).success).toBe(false);
  });
});
