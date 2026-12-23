import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listStripeReconciliationCandidates: vi.fn(),
  markStripeReconciled: vi.fn(),
  markStripeReconciliationFailed: vi.fn(),
}));
const paymentServiceMocks = vi.hoisted(() => ({
  createCheckoutForBooking: vi.fn(),
}));
const gatewayMocks = vi.hoisted(() => ({
  retrieveCheckoutSession: vi.fn(),
  expireCheckoutSession: vi.fn(),
}));
const webhookRepositoryMocks = vi.hoisted(() => ({
  reconcileCheckoutSession: vi.fn(),
  flagAmbiguousCheckoutForReview: vi.fn(),
}));

vi.mock('../src/modules/payment/payment.repository.js', () => ({
  paymentRepository: repositoryMocks,
}));
vi.mock('../src/modules/payment/payment.service.js', () => ({
  paymentService: paymentServiceMocks,
}));
vi.mock('../src/modules/payment/gateways/stripe/stripe.gateway.js', () => ({
  stripeGateway: gatewayMocks,
}));
vi.mock('../src/modules/payment/gateways/stripe/stripe.webhook.repository.js', () => ({
  stripeWebhookRepository: webhookRepositoryMocks,
}));

import { stripeReconciliationService } from '../src/modules/payment/gateways/stripe/stripe.reconciliation.service.js';

const now = new Date('2026-12-23T12:00:00.000Z');

describe('StripeReconciliationService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([]);
    repositoryMocks.markStripeReconciled.mockResolvedValue(undefined);
    repositoryMocks.markStripeReconciliationFailed.mockResolvedValue(undefined);
    paymentServiceMocks.createCheckoutForBooking.mockResolvedValue({
      checkoutUrl: 'https://checkout.stripe.com/test',
    });
    gatewayMocks.retrieveCheckoutSession.mockResolvedValue({
      id: 'cs_test_123',
      status: 'open',
      payment_status: 'unpaid',
    });
    gatewayMocks.expireCheckoutSession.mockResolvedValue({
      id: 'cs_test_123',
      status: 'expired',
      payment_status: 'unpaid',
    });
    webhookRepositoryMocks.flagAmbiguousCheckoutForReview.mockResolvedValue(true);
    webhookRepositoryMocks.reconcileCheckoutSession.mockResolvedValue({
      duplicate: false,
      outcome: 'BOOKING_EXPIRED',
    });
  });

  it('retries an ambiguous Checkout creation using the existing payment idempotency key path', async () => {
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([
      {
        id: 'payment-id',
        bookingId: 'booking-id',
        stripeCheckoutSessionId: null,
        stripeReconciliationAttempts: 0,
        checkoutCreationStartedAt: new Date(now.getTime() - 10 * 60_000),
        booking: { buyerId: 'buyer-id', holdExpiresAt: now },
      },
    ]);

    const result = await stripeReconciliationService.reconcileDuePayments(now);

    expect(paymentServiceMocks.createCheckoutForBooking).toHaveBeenCalledWith(
      'booking-id',
      'buyer-id',
    );
    expect(repositoryMocks.markStripeReconciled).toHaveBeenCalledWith(
      'payment-id',
      now,
      new Date(now.getTime() + 5 * 60_000),
    );
    expect(result).toMatchObject({ inspected: 1, reconciled: 1, failed: 0 });
  });

  it('moves unresolved old checkout creation to payment review instead of reusing an expired Stripe key', async () => {
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([
      {
        id: 'payment-id',
        bookingId: 'booking-id',
        stripeCheckoutSessionId: null,
        stripeReconciliationAttempts: 0,
        checkoutCreationStartedAt: new Date(now.getTime() - 24 * 60 * 60_000),
        booking: { buyerId: 'buyer-id', holdExpiresAt: new Date(now.getTime() - 1) },
      },
    ]);

    const result = await stripeReconciliationService.reconcileDuePayments(now);

    expect(webhookRepositoryMocks.flagAmbiguousCheckoutForReview).toHaveBeenCalledWith(
      'payment-id',
      now,
    );
    expect(paymentServiceMocks.createCheckoutForBooking).not.toHaveBeenCalled();
    expect(result).toMatchObject({ inspected: 1, reconciled: 1, failed: 0 });
  });

  it('expires an open Checkout Session only after the local hold expires', async () => {
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([
      {
        id: 'payment-id',
        bookingId: 'booking-id',
        stripeCheckoutSessionId: 'cs_test_123',
        stripeReconciliationAttempts: 0,
        booking: { buyerId: 'buyer-id', holdExpiresAt: new Date(now.getTime() - 1) },
      },
    ]);

    await stripeReconciliationService.reconcileDuePayments(now);

    expect(gatewayMocks.expireCheckoutSession).toHaveBeenCalledWith('cs_test_123');
    expect(webhookRepositoryMocks.reconcileCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'expired' }),
      now,
    );
  });

  it('reconciles a completed paid session through the existing webhook state machine', async () => {
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([
      {
        id: 'payment-id',
        bookingId: 'booking-id',
        stripeCheckoutSessionId: 'cs_test_123',
        stripeReconciliationAttempts: 0,
        booking: { buyerId: 'buyer-id', holdExpiresAt: new Date(now.getTime() + 60_000) },
      },
    ]);
    gatewayMocks.retrieveCheckoutSession.mockResolvedValue({
      id: 'cs_test_123',
      status: 'complete',
      payment_status: 'paid',
    });
    webhookRepositoryMocks.reconcileCheckoutSession.mockResolvedValue({
      duplicate: false,
      outcome: 'PAYMENT_CONFIRMED',
    });

    const result = await stripeReconciliationService.reconcileDuePayments(now);

    expect(webhookRepositoryMocks.reconcileCheckoutSession).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ inspected: 1, reconciled: 1, failed: 0 });
  });

  it('does not advance the reconciliation checkpoint when Stripe is unavailable', async () => {
    repositoryMocks.listStripeReconciliationCandidates.mockResolvedValue([
      {
        id: 'payment-id',
        bookingId: 'booking-id',
        stripeCheckoutSessionId: 'cs_test_123',
        stripeReconciliationAttempts: 0,
        booking: { buyerId: 'buyer-id', holdExpiresAt: new Date(now.getTime() + 60_000) },
      },
    ]);
    gatewayMocks.retrieveCheckoutSession.mockRejectedValue(new Error('Stripe unavailable'));

    const result = await stripeReconciliationService.reconcileDuePayments(now);

    expect(repositoryMocks.markStripeReconciled).not.toHaveBeenCalled();
    expect(repositoryMocks.markStripeReconciliationFailed).toHaveBeenCalledWith(
      'payment-id',
      new Date(now.getTime() + 60_000),
    );
    expect(result).toMatchObject({ inspected: 0, reconciled: 0, failed: 1 });
  });
});
