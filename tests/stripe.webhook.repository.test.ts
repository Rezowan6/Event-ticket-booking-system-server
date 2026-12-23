import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';

const prismaMocks = vi.hoisted(() => ({
  $transaction: vi.fn(),
  findWebhookEvent: vi.fn(),
  createWebhookEvent: vi.fn(),
  updateWebhookEvent: vi.fn(),
  isPrismaError: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    $transaction: prismaMocks.$transaction,
    stripeWebhookEvent: {
      findUnique: prismaMocks.findWebhookEvent,
    },
  },
}));

vi.mock('../src/utils/prisma.util.js', () => ({
  isPrismaError: prismaMocks.isPrismaError,
}));

import { stripeWebhookRepository } from '../src/modules/payment/gateways/stripe/stripe.webhook.repository.js';

const event = {
  id: 'evt_unknown_123',
  type: 'customer.created',
  livemode: false,
} as Stripe.Event;

describe('StripeWebhookRepository event ledger', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.createWebhookEvent.mockResolvedValue({ id: 'webhook-row-id' });
    prismaMocks.updateWebhookEvent.mockResolvedValue({});
    prismaMocks.$transaction.mockImplementation(async (callback) =>
      callback({
        stripeWebhookEvent: {
          create: prismaMocks.createWebhookEvent,
          update: prismaMocks.updateWebhookEvent,
        },
      }),
    );
    prismaMocks.isPrismaError.mockReturnValue(false);
  });

  it('routes reconciled completed Sessions through the same idempotent webhook processor', async () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const session = {
      id: 'cs_test_reconcile',
      status: 'complete',
      payment_status: 'paid',
      livemode: false,
    } as Stripe.Checkout.Session;
    const processSpy = vi
      .spyOn(stripeWebhookRepository, 'processEvent')
      .mockResolvedValue({ duplicate: false, outcome: 'PAYMENT_CONFIRMED' });

    const result = await stripeWebhookRepository.reconcileCheckoutSession(session, now);

    expect(result).toEqual({ duplicate: false, outcome: 'PAYMENT_CONFIRMED' });
    expect(processSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'reconcile_cs_test_reconcile_complete_paid',
        type: 'checkout.session.completed',
        livemode: false,
      }),
      now,
    );
    processSpy.mockRestore();
  });

  it('does not synthesize webhook events for an open Checkout Session', async () => {
    const processSpy = vi.spyOn(stripeWebhookRepository, 'processEvent');
    const result = await stripeWebhookRepository.reconcileCheckoutSession({
      id: 'cs_test_open',
      status: 'open',
      payment_status: 'unpaid',
      livemode: false,
    } as Stripe.Checkout.Session);

    expect(result).toEqual({ duplicate: false, outcome: 'IGNORED' });
    expect(processSpy).not.toHaveBeenCalled();
    processSpy.mockRestore();
  });

  it('moves an old unresolved Checkout creation to payment review and releases inventory atomically', async () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const checkoutCreationStartedAt = new Date(now.getTime() - 24 * 60 * 60_000);
    const findPayment = vi.fn().mockResolvedValue({
      id: 'payment-id',
      bookingId: 'booking-id',
      status: 'PENDING',
      stripeCheckoutSessionId: null,
      checkoutCreationStartedAt,
      checkoutExpiresAt: new Date(now.getTime() - 23 * 60 * 60_000),
      booking: {
        id: 'booking-id',
        status: 'PENDING_PAYMENT',
        holdExpiresAt: new Date(now.getTime() - 1),
        items: [{ id: 'booking-item-id', ticketTypeId: 'ticket-type-id', quantity: 2 }],
      },
    });
    const updateBooking = vi.fn().mockResolvedValue({ count: 1 });
    const updateTicketType = vi.fn().mockResolvedValue({ count: 1 });
    const createAudit = vi.fn().mockResolvedValue({});
    prismaMocks.$transaction.mockImplementation(async (callback) =>
      callback({
        payment: { findUnique: findPayment },
        booking: { updateMany: updateBooking },
        ticketType: { updateMany: updateTicketType },
        auditLog: { create: createAudit },
      }),
    );

    await expect(
      stripeWebhookRepository.flagAmbiguousCheckoutForReview('payment-id', now),
    ).resolves.toBe(true);

    expect(updateBooking).toHaveBeenCalledWith({
      where: { id: 'booking-id', status: 'PENDING_PAYMENT' },
      data: {
        status: 'PAYMENT_REVIEW',
        paymentReviewReason: 'CHECKOUT_CREATION_OUTCOME_UNKNOWN',
        paymentReviewAt: now,
        paymentReviewResolvedAt: null,
        holdExpiresAt: null,
      },
    });
    expect(updateTicketType).toHaveBeenCalledWith({
      where: {
        id: 'ticket-type-id',
        reservedQuantity: { gte: 2 },
      },
      data: {
        reservedQuantity: { decrement: 2 },
        availableQuantity: { increment: 2 },
      },
    });
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'STRIPE_CHECKOUT_CREATION_OUTCOME_UNKNOWN',
          entityType: 'PAYMENT',
          entityId: 'payment-id',
        }),
      }),
    );
  });

  it('audits a late successful payment after an ambiguous checkout was already moved to review', async () => {
    const updateBooking = vi.fn().mockResolvedValue({ count: 0 });
    const updatePayment = vi.fn().mockResolvedValue({ count: 1 });
    const createAudit = vi.fn().mockResolvedValue({});
    const internalRepository = stripeWebhookRepository as unknown as {
      confirmOrReviewPayment: (
        tx: {
          booking: { updateMany: typeof updateBooking };
          payment: { updateMany: typeof updatePayment };
          auditLog: { create: typeof createAudit };
        },
        payment: {
          id: string;
          status: 'PENDING';
          amount: number;
          currency: string;
          stripeCheckoutSessionId: string;
          booking: {
            id: string;
            status: 'PAYMENT_REVIEW';
            paymentReviewReason: string;
            items: never[];
          };
        },
        now: Date,
      ) => Promise<string>;
    };
    const now = new Date('2026-12-23T12:00:00.000Z');

    const outcome = await internalRepository.confirmOrReviewPayment(
      {
        booking: { updateMany: updateBooking },
        payment: { updateMany: updatePayment },
        auditLog: { create: createAudit },
      },
      {
        id: 'payment-id',
        status: 'PENDING',
        amount: 2500,
        currency: 'usd',
        stripeCheckoutSessionId: 'cs_late_paid',
        booking: {
          id: 'booking-id',
          status: 'PAYMENT_REVIEW',
          paymentReviewReason: 'CHECKOUT_CREATION_OUTCOME_UNKNOWN',
          items: [],
        },
      },
      now,
    );

    expect(outcome).toBe('PAYMENT_REVIEW');
    expect(updatePayment).toHaveBeenCalledWith({
      where: { id: 'payment-id', status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'SUCCEEDED', failureReason: null },
    });
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'LATE_PAYMENT_REQUIRES_REVIEW',
          metadata: expect.objectContaining({
            reason: 'CHECKOUT_CREATION_OUTCOME_UNKNOWN',
          }),
        }),
      }),
    );
  });

  it('records unknown signed event types as processed without mutating payment state', async () => {
    const result = await stripeWebhookRepository.processEvent(event);

    expect(result).toMatchObject({ duplicate: false, outcome: 'IGNORED' });
    expect(prismaMocks.createWebhookEvent).toHaveBeenCalledWith({
      data: {
        stripeEventId: event.id,
        eventType: event.type,
        processingStatus: 'RECEIVED',
      },
      select: { id: true },
    });
    expect(prismaMocks.updateWebhookEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'webhook-row-id' },
        data: expect.objectContaining({ processingStatus: 'PROCESSED' }),
      }),
    );
  });

  it('records a live/test mode mismatch as failed without processing the event', async () => {
    const liveEvent = { ...event, id: 'evt_wrong_mode', livemode: true } as Stripe.Event;

    const result = await stripeWebhookRepository.processEvent(liveEvent);

    expect(result).toEqual({ duplicate: false, outcome: 'MODE_MISMATCH' });
    expect(prismaMocks.updateWebhookEvent).toHaveBeenCalledWith({
      where: { id: 'webhook-row-id' },
      data: { processingStatus: 'FAILED' },
    });
  });

  it('acknowledges an event already recorded as processed', async () => {
    prismaMocks.$transaction.mockRejectedValue({ code: 'P2002' });
    prismaMocks.isPrismaError.mockReturnValue(true);
    prismaMocks.findWebhookEvent.mockResolvedValue({ processingStatus: 'PROCESSED' });

    const result = await stripeWebhookRepository.processEvent(event);

    expect(result).toEqual({ duplicate: true, outcome: 'DUPLICATE' });
    expect(prismaMocks.findWebhookEvent).toHaveBeenCalledWith({
      where: { stripeEventId: event.id },
      select: { processingStatus: true },
    });
  });

  it('propagates database failures so Stripe can retry delivery', async () => {
    prismaMocks.$transaction.mockRejectedValue(new Error('Database unavailable'));

    await expect(stripeWebhookRepository.processEvent(event)).rejects.toThrow(
      'Database unavailable',
    );
  });
});
