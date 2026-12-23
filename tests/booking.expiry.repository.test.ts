import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  bookingFindMany: vi.fn(),
  transaction: vi.fn(),
  bookingFindFirst: vi.fn(),
  bookingUpdateMany: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    booking: {
      findMany: prismaMocks.bookingFindMany,
    },
    $transaction: prismaMocks.transaction,
  },
}));

import { bookingRepository } from '../src/modules/booking/booking.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');

describe('BookingRepository background hold expiry safety', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.bookingFindMany.mockResolvedValue([]);
    prismaMocks.bookingFindFirst.mockResolvedValue({
      id: 'booking-id',
      status: 'PENDING_PAYMENT',
      holdExpiresAt: new Date(now.getTime() - 1),
      items: [{ ticketTypeId: 'ticket-type-id', quantity: 1 }],
      payments: [
        {
          stripeCheckoutSessionId: 'cs_test_123',
          checkoutCreationStartedAt: new Date(now.getTime() - 60_000),
        },
      ],
    });
    prismaMocks.bookingUpdateMany.mockResolvedValue({ count: 1 });
    prismaMocks.transaction.mockImplementation((callback) =>
      callback({
        booking: {
          findFirst: prismaMocks.bookingFindFirst,
          updateMany: prismaMocks.bookingUpdateMany,
        },
      }),
    );
  });

  it('selects only expired bookings without a Stripe Session or ambiguous Session creation', async () => {
    await bookingRepository.expirePendingBookings(now, 25);

    expect(prismaMocks.bookingFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PENDING_PAYMENT',
          payments: {
            none: {
              OR: [
                { stripeCheckoutSessionId: { not: null } },
                { checkoutCreationStartedAt: { not: null } },
              ],
            },
          },
        }),
        take: 25,
      }),
    );
  });

  it('does not release reserved inventory while a Stripe Session is still associated with the booking', async () => {
    const result = await bookingRepository.expirePendingBooking('booking-id', now);

    expect(result).toEqual({ kind: 'CHECKOUT_IN_PROGRESS' });
    expect(prismaMocks.bookingUpdateMany).not.toHaveBeenCalled();
  });
});
