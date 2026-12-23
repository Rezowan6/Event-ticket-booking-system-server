import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  createHold: vi.fn(),
  listMyBookings: vi.fn(),
  listAdminBookings: vi.fn(),
  listOrganizerEventBookings: vi.fn(),
  findMyBooking: vi.fn(),
  cancelPendingBooking: vi.fn(),
  expirePendingBooking: vi.fn(),
  expirePendingBookings: vi.fn(),
}));

const paymentMocks = vi.hoisted(() => ({
  assertConfigured: vi.fn(),
  createCheckoutForBooking: vi.fn(),
  cancelCheckoutForBooking: vi.fn(),
}));

vi.mock('../src/modules/booking/booking.repository.js', () => ({
  bookingRepository: repositoryMocks,
}));

vi.mock('../src/modules/payment/payment.service.js', () => ({
  paymentService: paymentMocks,
}));

import { bookingService } from '../src/modules/booking/booking.service.js';

const futureBooking = {
  id: 'booking-id',
  bookingCode: 'AABBCCDDEEFF001122334455',
  status: 'PENDING_PAYMENT',
  totalAmount: 2000,
  currency: 'usd',
  holdExpiresAt: new Date(Date.now() + 60_000),
  createdAt: new Date(),
  updatedAt: new Date(),
  items: [],
  payments: [],
};

describe('BookingService - Phase 10', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    paymentMocks.createCheckoutForBooking.mockResolvedValue({
      checkoutUrl: 'https://checkout.stripe.com/c/pay/test_session',
      checkoutExpiresAt: futureBooking.holdExpiresAt,
    });
  });

  it('requires an Idempotency-Key before creating a reservation', async () => {
    await expect(
      bookingService.createBooking('buyer-id', undefined, {
        items: [{ ticketTypeId: 'ticket-id', quantity: 1 }],
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });

    expect(repositoryMocks.createHold).not.toHaveBeenCalled();
  });

  it('rejects quantities above the configured booking limit', async () => {
    await expect(
      bookingService.createBooking('buyer-id', 'booking-request-123', {
        items: [{ ticketTypeId: 'ticket-id', quantity: 999_999 }],
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });

    expect(repositoryMocks.createHold).not.toHaveBeenCalled();
  });

  it('creates a booking using a SHA-256 request fingerprint', async () => {
    repositoryMocks.createHold.mockResolvedValue({
      kind: 'CREATED',
      booking: futureBooking,
    });

    const result = await bookingService.createBooking('buyer-id', 'booking-request-123', {
      items: [{ ticketTypeId: 'ticket-id', quantity: 2 }],
    });

    expect(result).toEqual({
      booking: futureBooking,
      checkoutUrl: 'https://checkout.stripe.com/c/pay/test_session',
      checkoutExpiresAt: futureBooking.holdExpiresAt,
      replayed: false,
    });
    expect(paymentMocks.assertConfigured).toHaveBeenCalledTimes(1);
    expect(paymentMocks.createCheckoutForBooking).toHaveBeenCalledWith('booking-id', 'buyer-id');
    expect(repositoryMocks.createHold).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerId: 'buyer-id',
        idempotencyKey: 'booking-request-123',
        requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
  });

  it('returns a replay without creating a second reservation', async () => {
    repositoryMocks.createHold.mockResolvedValue({
      kind: 'REPLAYED',
      booking: futureBooking,
    });

    const result = await bookingService.createBooking('buyer-id', 'booking-request-123', {
      items: [{ ticketTypeId: 'ticket-id', quantity: 2 }],
    });

    expect(result.replayed).toBe(true);
    expect(result.checkoutUrl).toBe('https://checkout.stripe.com/c/pay/test_session');
    expect(repositoryMocks.createHold).toHaveBeenCalledTimes(1);
  });

  it('maps a reused key with a different payload to an idempotency conflict', async () => {
    repositoryMocks.createHold.mockResolvedValue({ kind: 'IDEMPOTENCY_CONFLICT' });

    await expect(
      bookingService.createBooking('buyer-id', 'booking-request-123', {
        items: [{ ticketTypeId: 'ticket-id', quantity: 2 }],
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('maps inventory exhaustion to a conflict', async () => {
    repositoryMocks.createHold.mockResolvedValue({ kind: 'INSUFFICIENT_INVENTORY' });

    await expect(
      bookingService.createBooking('buyer-id', 'booking-request-123', {
        items: [{ ticketTypeId: 'ticket-id', quantity: 2 }],
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INSUFFICIENT_INVENTORY' });
  });

  it('does not allow cancelling a non-pending booking', async () => {
    paymentMocks.cancelCheckoutForBooking.mockRejectedValue({
      statusCode: 409,
      code: 'CONFLICT',
    });

    await expect(bookingService.cancelMyBooking('booking-id', 'buyer-id')).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('delegates Admin booking filters to the paginated repository query', async () => {
    const query = {
      page: 1,
      pageSize: 10,
      sortBy: 'createdAt' as const,
      sortOrder: 'desc' as const,
    };
    const result = {
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    };
    repositoryMocks.listAdminBookings.mockResolvedValue(result);

    await expect(bookingService.listAdminBookings(query)).resolves.toEqual(result);
    expect(repositoryMocks.listAdminBookings).toHaveBeenCalledWith(query);
  });

  it('scopes Organizer bookings to an owned event and hides foreign events', async () => {
    const query = {
      page: 1,
      pageSize: 10,
      sortBy: 'createdAt' as const,
      sortOrder: 'desc' as const,
    };
    const result = {
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    };
    repositoryMocks.listOrganizerEventBookings.mockResolvedValue(result);

    await expect(
      bookingService.listOrganizerEventBookings('event-id', 'organizer-a', query),
    ).resolves.toEqual(result);
    expect(repositoryMocks.listOrganizerEventBookings).toHaveBeenCalledWith(
      'event-id',
      'organizer-a',
      query,
    );

    repositoryMocks.listOrganizerEventBookings.mockResolvedValue(null);
    await expect(
      bookingService.listOrganizerEventBookings('foreign-event-id', 'organizer-a', query),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('returns 404 when the booking is not owned by the attendee', async () => {
    repositoryMocks.findMyBooking.mockResolvedValue(null);

    await expect(bookingService.getMyBooking('booking-id', 'buyer-id')).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  });
});
