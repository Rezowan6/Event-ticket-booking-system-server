import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  findCheckoutContext: vi.fn(),
  beginCheckoutSessionCreation: vi.fn(),
  persistCheckoutSession: vi.fn(),
}));

const bookingRepositoryMocks = vi.hoisted(() => ({
  expirePendingBooking: vi.fn(),
  cancelPendingBooking: vi.fn(),
  failPendingBookingCheckout: vi.fn(),
}));

const stripeMocks = vi.hoisted(() => ({
  getStripeClient: vi.fn(),
  createCheckoutSession: vi.fn(),
  expireCheckoutSession: vi.fn(),
  retrieveCheckoutSession: vi.fn(),
  isDefinitiveRequestError: vi.fn(),
}));

vi.mock('../src/modules/payment/payment.repository.js', () => ({
  paymentRepository: repositoryMocks,
}));

vi.mock('../src/modules/booking/booking.repository.js', () => ({
  bookingRepository: bookingRepositoryMocks,
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.client.js', () => ({
  getStripeClient: stripeMocks.getStripeClient,
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.gateway.js', () => ({
  stripeGateway: {
    createCheckoutSession: stripeMocks.createCheckoutSession,
    expireCheckoutSession: stripeMocks.expireCheckoutSession,
    retrieveCheckoutSession: stripeMocks.retrieveCheckoutSession,
    isDefinitiveRequestError: stripeMocks.isDefinitiveRequestError,
  },
}));

const webhookMocks = vi.hoisted(() => ({
  reconcileCheckoutSession: vi.fn(),
  flagAmbiguousCheckoutForReview: vi.fn(),
}));
vi.mock('../src/modules/payment/gateways/stripe/stripe.webhook.repository.js', () => ({
  stripeWebhookRepository: webhookMocks,
}));

import { paymentService } from '../src/modules/payment/payment.service.js';

const fixedNow = new Date('2026-12-23T12:00:00.000Z');
const bookingCreatedAt = new Date('2026-12-23T11:59:00.000Z');
const sessionExpiresAt = new Date('2026-12-23T13:05:00.000Z');
const sessionExpiresSeconds = Math.floor(sessionExpiresAt.getTime() / 1000);

const checkoutContext = {
  id: 'booking-id',
  buyerId: 'buyer-id',
  status: 'PENDING_PAYMENT',
  totalAmount: 2500,
  currency: 'usd',
  holdExpiresAt: new Date('2026-12-23T12:29:00.000Z'),
  createdAt: bookingCreatedAt,
  buyer: { email: 'attendee@example.com', name: 'Attendee' },
  items: [
    {
      id: 'item-id',
      ticketNameSnapshot: 'General Admission',
      eventTitleSnapshot: 'Sample Event',
      unitPriceSnapshot: 2500,
      quantity: 1,
      lineTotal: 2500,
      ticketType: { event: { title: 'Sample Event', venue: 'Main Hall', startsAt: fixedNow } },
    },
  ],
  payments: [
    {
      id: 'payment-id',
      status: 'PENDING',
      amount: 2500,
      currency: 'usd',
      stripeCheckoutSessionId: null,
      stripeCheckoutSessionUrl: null,
      stripePaymentIntentId: null,
      checkoutCreationStartedAt: null,
      checkoutExpiresAt: null,
    },
  ],
};

const stripeSession = {
  id: 'cs_test_session',
  url: 'https://checkout.stripe.com/c/pay/cs_test_session',
  mode: 'payment',
  status: 'open',
  livemode: false,
  client_reference_id: 'booking-id',
  metadata: { bookingId: 'booking-id', paymentId: 'payment-id' },
  amount_total: 2500,
  currency: 'usd',
  expires_at: sessionExpiresSeconds,
  payment_intent: 'pi_test_intent',
};

describe('PaymentService - Stripe Checkout Phase 11', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    vi.resetAllMocks();
    stripeMocks.getStripeClient.mockReturnValue({});
    repositoryMocks.findCheckoutContext.mockResolvedValue(checkoutContext);
    repositoryMocks.beginCheckoutSessionCreation.mockImplementation((input) => ({
      expiresAt: sessionExpiresAt,
      successUrl: input.successUrl,
      cancelUrl: input.cancelUrl,
    }));
    repositoryMocks.persistCheckoutSession.mockResolvedValue(undefined);
    stripeMocks.createCheckoutSession.mockResolvedValue(stripeSession);
    stripeMocks.expireCheckoutSession.mockResolvedValue({ ...stripeSession, status: 'expired' });
    stripeMocks.retrieveCheckoutSession.mockResolvedValue({ ...stripeSession, status: 'open' });
    bookingRepositoryMocks.cancelPendingBooking.mockResolvedValue({
      kind: 'UPDATED',
      booking: { id: 'booking-id', status: 'CANCELLED' },
    });
    stripeMocks.isDefinitiveRequestError.mockReturnValue(false);
    webhookMocks.flagAmbiguousCheckoutForReview.mockResolvedValue(true);
  });

  it('creates a Checkout Session using the persisted booking snapshot and stable payment idempotency key', async () => {
    const result = await paymentService.createCheckoutForBooking('booking-id', 'buyer-id');

    expect(result).toEqual({
      checkoutUrl: stripeSession.url,
      checkoutExpiresAt: sessionExpiresAt,
    });
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'booking-id',
        paymentId: 'payment-id',
        customerEmail: 'attendee@example.com',
        currency: 'usd',
        lineItems: [{ name: 'Sample Event — General Admission', unitAmount: 2500, quantity: 1 }],
        expiresAt: sessionExpiresAt,
      }),
      'booking-checkout-payment-id',
    );
    expect(repositoryMocks.beginCheckoutSessionCreation).toHaveBeenCalledWith(
      expect.objectContaining({
        successUrl: expect.stringContaining('/checkout/success?bookingId=booking-id'),
        cancelUrl: expect.stringContaining('/checkout/cancel?bookingId=booking-id'),
      }),
    );
    expect(repositoryMocks.persistCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'booking-id',
        paymentId: 'payment-id',
        sessionId: 'cs_test_session',
        sessionUrl: stripeSession.url,
        paymentIntentId: 'pi_test_intent',
        expiresAt: sessionExpiresAt,
      }),
    );
  });

  it('reuses persisted success and cancel URLs instead of current frontend configuration', async () => {
    const persistedSuccessUrl =
      'https://previous-client.example/checkout/success?bookingId=booking-id&session_id={CHECKOUT_SESSION_ID}';
    const persistedCancelUrl =
      'https://previous-client.example/checkout/cancel?bookingId=booking-id';
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      payments: [
        {
          ...checkoutContext.payments[0],
          checkoutSuccessUrl: persistedSuccessUrl,
          checkoutCancelUrl: persistedCancelUrl,
        },
      ],
    });

    await paymentService.createCheckoutForBooking('booking-id', 'buyer-id');

    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        successUrl: persistedSuccessUrl,
        cancelUrl: persistedCancelUrl,
      }),
      'booking-checkout-payment-id',
    );
  });

  it('returns a previously persisted Checkout URL without creating another Stripe Session', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: sessionExpiresAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          stripeCheckoutSessionId: 'cs_test_session',
          stripeCheckoutSessionUrl: stripeSession.url,
          checkoutCreationStartedAt: fixedNow,
        },
      ],
    });

    const result = await paymentService.createCheckoutForBooking('booking-id', 'buyer-id');

    expect(result.checkoutUrl).toBe(stripeSession.url);
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('reuses the persisted expiry when retrying an in-flight Checkout creation', async () => {
    repositoryMocks.findCheckoutContext
      .mockResolvedValueOnce(checkoutContext)
      .mockResolvedValueOnce({
        ...checkoutContext,
        holdExpiresAt: sessionExpiresAt,
        payments: [
          {
            ...checkoutContext.payments[0],
            checkoutCreationStartedAt: fixedNow,
            checkoutExpiresAt: sessionExpiresAt,
          },
        ],
      });
    repositoryMocks.beginCheckoutSessionCreation.mockResolvedValue(null);

    const result = await paymentService.createCheckoutForBooking('booking-id', 'buyer-id');

    expect(result.checkoutUrl).toBe(stripeSession.url);
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ expiresAt: sessionExpiresAt }),
      'booking-checkout-payment-id',
    );
  });

  it('expires a booking whose inventory hold has already elapsed', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: new Date('2026-12-23T11:59:59.000Z'),
    });

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(bookingRepositoryMocks.expirePendingBooking).toHaveBeenCalledWith(
      'booking-id',
      fixedNow,
    );
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('recovers an ambiguous Checkout creation after hold expiry with the original idempotency request', async () => {
    const expiredAt = new Date('2026-12-23T11:59:00.000Z');
    const expiredSession = {
      ...stripeSession,
      url: null,
      status: 'expired',
      expires_at: Math.floor(expiredAt.getTime() / 1000),
    };
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: expiredAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          checkoutCreationStartedAt: new Date('2026-12-23T11:00:00.000Z'),
          checkoutExpiresAt: expiredAt,
        },
      ],
    });
    stripeMocks.createCheckoutSession.mockResolvedValue(expiredSession);

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(repositoryMocks.beginCheckoutSessionCreation).not.toHaveBeenCalled();
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ expiresAt: expiredAt }),
      'booking-checkout-payment-id',
    );
    expect(webhookMocks.reconcileCheckoutSession).toHaveBeenCalledWith(expiredSession);
    expect(bookingRepositoryMocks.expirePendingBooking).not.toHaveBeenCalled();
  });

  it('never releases inventory for an authentication failure during ambiguous recovery', async () => {
    const expiredAt = new Date('2026-12-23T11:59:00.000Z');
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: expiredAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          checkoutCreationStartedAt: new Date('2026-12-23T11:00:00.000Z'),
          checkoutExpiresAt: expiredAt,
        },
      ],
    });
    stripeMocks.createCheckoutSession.mockRejectedValue(new Error('Stripe authentication failed'));
    stripeMocks.isDefinitiveRequestError.mockReturnValue(true);

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });

    expect(bookingRepositoryMocks.failPendingBookingCheckout).not.toHaveBeenCalled();
    expect(bookingRepositoryMocks.expirePendingBooking).not.toHaveBeenCalled();
  });

  it('does not retry an ambiguous Checkout creation after the Stripe idempotency window', async () => {
    const oldAttemptAt = new Date(fixedNow.getTime() - 24 * 60 * 60_000);
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: new Date(fixedNow.getTime() - 1),
      payments: [
        {
          ...checkoutContext.payments[0],
          checkoutCreationStartedAt: oldAttemptAt,
          checkoutExpiresAt: new Date(fixedNow.getTime() - 23 * 60 * 60_000),
        },
      ],
    });

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(webhookMocks.flagAmbiguousCheckoutForReview).toHaveBeenCalledWith(
      'payment-id',
      fixedNow,
    );
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    expect(repositoryMocks.beginCheckoutSessionCreation).not.toHaveBeenCalled();
  });

  it('rejects inconsistent persisted payment totals before calling Stripe', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      payments: [{ ...checkoutContext.payments[0], amount: 2400 }],
    });

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('releases inventory after a definitive Stripe request error', async () => {
    const stripeError = new Error('Invalid Stripe Checkout parameters');
    stripeMocks.createCheckoutSession.mockRejectedValue(stripeError);
    stripeMocks.isDefinitiveRequestError.mockReturnValue(true);

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(bookingRepositoryMocks.failPendingBookingCheckout).toHaveBeenCalledWith(
      'booking-id',
      'buyer-id',
    );
  });

  it('keeps the hold for retry after an ambiguous network failure', async () => {
    stripeMocks.createCheckoutSession.mockRejectedValue(new Error('socket timeout'));

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(bookingRepositoryMocks.failPendingBookingCheckout).not.toHaveBeenCalled();
  });

  it('expires the Stripe Session before releasing inventory on attendee cancellation', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: sessionExpiresAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          stripeCheckoutSessionId: 'cs_test_session',
          stripeCheckoutSessionUrl: stripeSession.url,
        },
      ],
    });

    const result = await paymentService.cancelCheckoutForBooking('booking-id', 'buyer-id');

    expect(stripeMocks.expireCheckoutSession).toHaveBeenCalledWith('cs_test_session');
    expect(bookingRepositoryMocks.cancelPendingBooking).toHaveBeenCalledWith(
      'booking-id',
      'buyer-id',
    );
    expect(result.status).toBe('CANCELLED');
  });

  it('does not release inventory while Stripe Session creation is in flight', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      payments: [
        {
          ...checkoutContext.payments[0],
          checkoutCreationStartedAt: fixedNow,
        },
      ],
    });

    await expect(
      paymentService.cancelCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(bookingRepositoryMocks.cancelPendingBooking).not.toHaveBeenCalled();
    expect(stripeMocks.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('does not release inventory when Stripe reports the Session is already complete', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: sessionExpiresAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          stripeCheckoutSessionId: 'cs_test_session',
          stripeCheckoutSessionUrl: stripeSession.url,
        },
      ],
    });
    stripeMocks.expireCheckoutSession.mockRejectedValue(new Error('Session is complete'));
    stripeMocks.retrieveCheckoutSession.mockResolvedValue({
      ...stripeSession,
      status: 'complete',
    });

    await expect(
      paymentService.cancelCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(bookingRepositoryMocks.cancelPendingBooking).not.toHaveBeenCalled();
  });

  it('does not release inventory when Stripe Session state cannot be determined', async () => {
    repositoryMocks.findCheckoutContext.mockResolvedValue({
      ...checkoutContext,
      holdExpiresAt: sessionExpiresAt,
      payments: [
        {
          ...checkoutContext.payments[0],
          stripeCheckoutSessionId: 'cs_test_session',
          stripeCheckoutSessionUrl: stripeSession.url,
        },
      ],
    });
    stripeMocks.expireCheckoutSession.mockRejectedValue(new Error('Stripe unavailable'));
    stripeMocks.retrieveCheckoutSession.mockRejectedValue(new Error('Stripe unavailable'));

    await expect(
      paymentService.cancelCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(bookingRepositoryMocks.cancelPendingBooking).not.toHaveBeenCalled();
  });

  it('rejects an unexpected Checkout URL host', async () => {
    stripeMocks.createCheckoutSession.mockResolvedValue({
      ...stripeSession,
      url: 'https://attacker.example/checkout',
    });

    await expect(
      paymentService.createCheckoutForBooking('booking-id', 'buyer-id'),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(repositoryMocks.persistCheckoutSession).not.toHaveBeenCalled();
  });
});
