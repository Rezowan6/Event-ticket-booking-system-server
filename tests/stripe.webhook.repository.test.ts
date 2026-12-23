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
