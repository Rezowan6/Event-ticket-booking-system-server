import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    payment: {
      findMany: prismaMocks.findMany,
      updateMany: prismaMocks.updateMany,
    },
  },
}));

import { paymentRepository } from '../src/modules/payment/payment.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');
const staleBefore = new Date(now.getTime() - 5 * 60_000);

describe('PaymentRepository Stripe reconciliation persistence', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.findMany.mockResolvedValue([]);
    prismaMocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it('selects only pending payments with due reconciliation and stale ambiguous creation', async () => {
    await paymentRepository.listStripeReconciliationCandidates(now, staleBefore, 25);

    expect(prismaMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PENDING',
          checkoutCreationStartedAt: { not: null },
          AND: [
            {
              OR: [
                { stripeCheckoutSessionId: { not: null } },
                {
                  stripeCheckoutSessionId: null,
                  checkoutCreationStartedAt: { lte: staleBefore },
                },
              ],
            },
            {
              OR: [
                { stripeReconciliationNextAt: null },
                { stripeReconciliationNextAt: { lte: now } },
              ],
            },
          ],
        }),
        take: 25,
      }),
    );
  });

  it('resets retry attempts and schedules the next healthy reconciliation check', async () => {
    const nextAt = new Date(now.getTime() + 5 * 60_000);
    await paymentRepository.markStripeReconciled('payment-id', now, nextAt);

    expect(prismaMocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'payment-id', status: 'PENDING' },
      data: {
        stripeReconciledAt: now,
        stripeReconciliationAttempts: 0,
        stripeReconciliationNextAt: nextAt,
      },
    });
  });

  it('increments retry attempts and persists the next backoff time after failure', async () => {
    const nextAt = new Date(now.getTime() + 60_000);
    await paymentRepository.markStripeReconciliationFailed('payment-id', nextAt);

    expect(prismaMocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'payment-id', status: 'PENDING' },
      data: {
        stripeReconciliationAttempts: { increment: 1 },
        stripeReconciliationNextAt: nextAt,
      },
    });
  });
});
