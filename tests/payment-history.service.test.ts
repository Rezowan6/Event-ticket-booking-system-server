import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listMine: vi.fn(),
}));

vi.mock('../src/modules/payment/payment.repository.js', () => ({
  paymentRepository: repositoryMocks,
}));

vi.mock('../src/modules/booking/booking.repository.js', () => ({
  bookingRepository: {
    expirePendingBooking: vi.fn(),
    cancelPendingBooking: vi.fn(),
    failPendingBookingCheckout: vi.fn(),
  },
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.client.js', () => ({
  getStripeClient: vi.fn(),
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.gateway.js', () => ({
  stripeGateway: {},
}));

import { paymentService } from '../src/modules/payment/payment.service.js';

describe('PaymentService attendee history', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('delegates payment history to the buyer-scoped repository query', async () => {
    const result = {
      data: [
        {
          id: 'payment-id',
          status: 'SUCCEEDED',
          amount: 2500,
          currency: 'usd',
          booking: { id: 'booking-id', bookingCode: 'BOOKING123', status: 'CONFIRMED' },
        },
      ],
      meta: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    };
    repositoryMocks.listMine.mockResolvedValue(result);

    await expect(
      paymentService.listMyPayments('attendee-id', { page: 1, pageSize: 10 }),
    ).resolves.toBe(result);

    expect(repositoryMocks.listMine).toHaveBeenCalledWith('attendee-id', {
      page: 1,
      pageSize: 10,
    });
  });
});
