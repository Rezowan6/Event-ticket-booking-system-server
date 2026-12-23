import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findPayment: vi.fn(),
  updateBooking: vi.fn(),
  updatePayment: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    $transaction: prismaMocks.transaction,
  },
}));

import { paymentRepository } from '../src/modules/payment/payment.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');
const firstAttemptAt = new Date('2026-12-23T11:00:00.000Z');
const persistedExpiry = new Date('2026-12-23T13:05:00.000Z');
const persistedSuccessUrl =
  'https://old-client.example/checkout/success?bookingId=booking-id&session_id={CHECKOUT_SESSION_ID}';
const persistedCancelUrl =
  'https://old-client.example/checkout/cancel?bookingId=booking-id';

describe('PaymentRepository immutable Checkout request snapshot', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.findPayment.mockResolvedValue({
      status: 'PENDING',
      stripeCheckoutSessionId: null,
      checkoutCreationStartedAt: firstAttemptAt,
      checkoutExpiresAt: persistedExpiry,
      checkoutSuccessUrl: persistedSuccessUrl,
      checkoutCancelUrl: persistedCancelUrl,
    });
    prismaMocks.updateBooking.mockResolvedValue({ count: 1 });
    prismaMocks.updatePayment.mockResolvedValue({ count: 1 });
    prismaMocks.transaction.mockImplementation((callback) =>
      callback({
        payment: {
          findUnique: prismaMocks.findPayment,
          updateMany: prismaMocks.updatePayment,
        },
        booking: {
          updateMany: prismaMocks.updateBooking,
        },
      }),
    );
  });

  it('returns no claim when the conditional Payment update loses the race', async () => {
    prismaMocks.updatePayment.mockResolvedValue({ count: 0 });

    await expect(
      paymentRepository.beginCheckoutSessionCreation({
        bookingId: 'booking-id',
        buyerId: 'buyer-id',
        paymentId: 'payment-id',
        now,
        expiresAt: persistedExpiry,
        successUrl: persistedSuccessUrl,
        cancelUrl: persistedCancelUrl,
      }),
    ).resolves.toBeNull();
  });

  it('preserves the first attempt time, expiry and return URLs on an idempotent retry', async () => {
    await expect(
      paymentRepository.beginCheckoutSessionCreation({
        bookingId: 'booking-id',
        buyerId: 'buyer-id',
        paymentId: 'payment-id',
        now,
        expiresAt: new Date('2026-12-23T13:10:00.000Z'),
        successUrl: 'https://new-client.example/checkout/success',
        cancelUrl: 'https://new-client.example/checkout/cancel',
      }),
    ).resolves.toEqual({
      expiresAt: persistedExpiry,
      successUrl: persistedSuccessUrl,
      cancelUrl: persistedCancelUrl,
    });

    expect(prismaMocks.updateBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { holdExpiresAt: persistedExpiry },
      }),
    );
    expect(prismaMocks.updatePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          checkoutCreationStartedAt: firstAttemptAt,
          checkoutExpiresAt: persistedExpiry,
          checkoutSuccessUrl: persistedSuccessUrl,
          checkoutCancelUrl: persistedCancelUrl,
        },
      }),
    );
  });
});
