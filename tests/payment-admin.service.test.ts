import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listPayments: vi.fn(),
  findPaymentReviewBooking: vi.fn(),
  claimFullRefund: vi.fn(),
  recordRefundProviderReference: vi.fn(),
  revertFailedRefundClaim: vi.fn(),
}));

const gatewayMocks = vi.hoisted(() => ({
  createFullRefund: vi.fn(),
  isDefinitiveRequestError: vi.fn(),
}));

vi.mock('../src/modules/payment/payment.admin.repository.js', () => ({
  paymentAdminRepository: repositoryMocks,
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.gateway.js', () => ({
  stripeGateway: gatewayMocks,
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.client.js', () => ({
  getStripeClient: vi.fn(),
}));

import { paymentAdminService } from '../src/modules/payment/payment.admin.service.js';

describe('PaymentAdminService', () => {
  beforeEach(() => vi.resetAllMocks());

  it('returns paginated admin payment data from the repository', async () => {
    const result = { data: [], meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 } };
    repositoryMocks.listPayments.mockResolvedValue(result);

    await expect(
      paymentAdminService.listPayments({ page: 1, pageSize: 10 }),
    ).resolves.toBe(result);
  });

  it('does not expose Stripe PaymentIntent identifiers in payment-review details', async () => {
    repositoryMocks.findPaymentReviewBooking.mockResolvedValue({
      id: 'booking-id',
      payments: [
        {
          id: 'payment-id',
          provider: 'stripe',
          status: 'SUCCEEDED',
          amount: 5000,
          currency: 'usd',
          stripePaymentIntentId: 'pi_secret_reference',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });

    const result = await paymentAdminService.getPaymentReviewBooking('booking-id');

    expect(result.payments[0]).not.toHaveProperty('stripePaymentIntentId');
    expect(result.payments[0]).toMatchObject({ id: 'payment-id', status: 'SUCCEEDED' });
  });

  it('retries an already-pending refund with the same Stripe idempotency key', async () => {
    repositoryMocks.claimFullRefund.mockResolvedValue({
      kind: 'ALREADY_PENDING',
      booking: { id: 'booking-id' },
      paymentId: 'payment-id',
      paymentIntentId: 'pi_test',
    });
    gatewayMocks.createFullRefund.mockResolvedValue({ id: 're_test', status: 'pending' });

    await paymentAdminService.requestFullRefund(
      'booking-id',
      'another-admin-id',
      'retrying the previous refund request',
    );

    expect(gatewayMocks.createFullRefund).toHaveBeenCalledWith(
      'pi_test',
      { bookingId: 'booking-id', paymentId: 'payment-id' },
      'admin-booking-refund-booking-id',
    );
    expect(repositoryMocks.claimFullRefund).toHaveBeenCalledOnce();
  });

  it('does not call Stripe when booking is not in PAYMENT_REVIEW', async () => {
    repositoryMocks.claimFullRefund.mockResolvedValue({ kind: 'NOT_REVIEWABLE' });

    await expect(
      paymentAdminService.requestFullRefund('booking-id', 'admin-id', 'manual review'),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(gatewayMocks.createFullRefund).not.toHaveBeenCalled();
  });

  it('keeps the refund pending until webhook confirmation', async () => {
    repositoryMocks.claimFullRefund.mockResolvedValue({
      kind: 'UPDATED',
      booking: { id: 'booking-id' },
      paymentId: 'payment-id',
      paymentIntentId: 'pi_test',
    });
    gatewayMocks.createFullRefund.mockResolvedValue({ id: 're_test', status: 'pending' });

    const result = await paymentAdminService.requestFullRefund(
      'booking-id',
      'admin-id',
      'late payment after reservation release',
    );

    expect(gatewayMocks.createFullRefund).toHaveBeenCalledWith(
      'pi_test',
      { bookingId: 'booking-id', paymentId: 'payment-id' },
      'admin-booking-refund-booking-id',
    );
    expect(result).toMatchObject({
      bookingStatus: 'REFUND_PENDING',
      paymentStatus: 'REFUND_PENDING',
    });
    expect(repositoryMocks.revertFailedRefundClaim).not.toHaveBeenCalled();
  });

  it('reverts the claim after a definitive Stripe request rejection', async () => {
    const error = new Error('invalid request');
    repositoryMocks.claimFullRefund.mockResolvedValue({
      kind: 'UPDATED',
      booking: { id: 'booking-id' },
      paymentId: 'payment-id',
      paymentIntentId: 'pi_test',
    });
    gatewayMocks.createFullRefund.mockRejectedValue(error);
    gatewayMocks.isDefinitiveRequestError.mockReturnValue(true);

    await expect(
      paymentAdminService.requestFullRefund('booking-id', 'admin-id', 'refund review reason'),
    ).rejects.toMatchObject({ statusCode: 503 });

    expect(repositoryMocks.revertFailedRefundClaim).toHaveBeenCalledWith(
      'booking-id',
      'payment-id',
      'admin-id',
      'Error',
    );
  });
});
