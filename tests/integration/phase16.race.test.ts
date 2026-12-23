import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { Prisma } from '@prisma/client';
import { prisma } from '../../src/database/prisma.js';
import { authRepository } from '../../src/modules/auth/auth.repository.js';
import { bookingRepository } from '../../src/modules/booking/booking.repository.js';
import {
  createBookingRequestHash,
  generateBookingCode,
} from '../../src/modules/booking/booking.policy.js';
import { stripeWebhookRepository } from '../../src/modules/payment/gateways/stripe/stripe.webhook.repository.js';
import { userRepository } from '../../src/modules/user/user.repository.js';

const runId = randomUUID().replaceAll('-', '');
const fixtureUserIds: string[] = [];
const eventIds: string[] = [];
const ticketTypeIds: string[] = [];
const bookingIds: string[] = [];
const webhookEventIds: string[] = [];
const notificationKeys: string[] = [];

let organizerId: string;

function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
}

async function createUser(role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN' = 'ATTENDEE') {
  const user = await prisma.user.create({
    data: {
      name: `Phase 16 ${role}`,
      email: `${runId}-${randomUUID()}@phase16.invalid`,
      role,
      status: 'ACTIVE',
    },
  });
  fixtureUserIds.push(user.id);
  return user;
}

async function createEventAndTicket(totalQuantity: number, priceAmount = 1_250) {
  const now = new Date();
  const startsAt = new Date(now.getTime() + 24 * 60 * 60_000);
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60_000);
  const event = await prisma.event.create({
    data: {
      organizerId,
      title: `Phase 16 race event ${randomUUID()}`,
      slug: `phase16-${runId}-${randomUUID().slice(0, 8)}`,
      category: 'conference',
      description: 'Temporary integration-test fixture',
      venue: 'Test Venue',
      city: 'Dhaka',
      startsAt,
      endsAt,
      timezone: 'Asia/Dhaka',
      status: 'PUBLISHED',
    },
  });
  eventIds.push(event.id);

  const ticketType = await prisma.ticketType.create({
    data: {
      eventId: event.id,
      name: 'Standard',
      priceAmount,
      currency: 'usd',
      totalQuantity,
      availableQuantity: totalQuantity,
      reservedQuantity: 0,
      soldQuantity: 0,
    },
  });
  ticketTypeIds.push(ticketType.id);

  return { event, ticketType };
}

async function createHold(
  buyerId: string,
  ticketTypeId: string,
  quantity: number,
  idempotencySuffix: string,
  holdExpiresAt = new Date(Date.now() + 10 * 60_000),
) {
  const now = new Date();
  const result = await bookingRepository.createHold({
    buyerId,
    idempotencyKey: `phase16-${runId}-${idempotencySuffix}`,
    requestHash: createBookingRequestHash([{ ticketTypeId, quantity }]),
    bookingCode: generateBookingCode(),
    holdExpiresAt,
    now,
    items: [{ ticketTypeId, quantity }],
  });

  if (result.kind === 'CREATED' || result.kind === 'REPLAYED') {
    bookingIds.push(result.booking.id);
  }

  return result;
}

async function expectOnlySerializationRejections(
  results: PromiseSettledResult<unknown>[],
): Promise<void> {
  for (const result of results) {
    if (result.status === 'rejected' && !isSerializationConflict(result.reason)) {
      throw result.reason;
    }
  }
}

describe('Phase 16 PostgreSQL race and integrity tests', () => {
  beforeAll(async () => {
    await prisma.$connect();
    const organizer = await createUser('ORGANIZER');
    organizerId = organizer.id;
  });

  afterAll(async () => {
    try {
      await prisma.notificationOutbox.deleteMany({
        where: { dedupeKey: { in: notificationKeys } },
      });
      await prisma.stripeWebhookEvent.deleteMany({
        where: { stripeEventId: { in: webhookEventIds } },
      });
      await prisma.issuedTicket.deleteMany({
        where: { ownerId: { in: fixtureUserIds } },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: fixtureUserIds } },
            { entityId: { in: [...bookingIds, ...eventIds, ...ticketTypeIds] } },
          ],
        },
      });
      await prisma.payment.deleteMany({
        where: { bookingId: { in: bookingIds } },
      });
      await prisma.booking.deleteMany({
        where: { id: { in: bookingIds } },
      });
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: fixtureUserIds } },
      });
      await prisma.oAuthAccount.deleteMany({
        where: { userId: { in: fixtureUserIds } },
      });
      await prisma.ticketType.deleteMany({
        where: { id: { in: ticketTypeIds } },
      });
      await prisma.event.deleteMany({
        where: { id: { in: eventIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: fixtureUserIds } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('allows at most one buyer to reserve the final ticket concurrently', async () => {
    const { ticketType } = await createEventAndTicket(1);
    const buyers = await Promise.all(
      Array.from({ length: 8 }, () => createUser('ATTENDEE')),
    );

    const results = await Promise.allSettled(
      buyers.map((buyer, index) =>
        createHold(buyer.id, ticketType.id, 1, `last-ticket-${index}`),
      ),
    );
    await expectOnlySerializationRejections(results);

    const created = results.filter(
      (result) => result.status === 'fulfilled' && result.value.kind === 'CREATED',
    );
    expect(created).toHaveLength(1);

    const inventory = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketType.id },
      select: {
        totalQuantity: true,
        availableQuantity: true,
        reservedQuantity: true,
        soldQuantity: true,
      },
    });
    expect(inventory).toEqual({
      totalQuantity: 1,
      availableQuantity: 0,
      reservedQuantity: 1,
      soldQuantity: 0,
    });
  });

  it('never accepts more than N tickets across concurrent multi-ticket reservations', async () => {
    const { ticketType } = await createEventAndTicket(5);
    const buyers = await Promise.all(
      Array.from({ length: 6 }, () => createUser('ATTENDEE')),
    );

    const results = await Promise.allSettled(
      buyers.map((buyer, index) =>
        createHold(buyer.id, ticketType.id, 2, `capacity-${index}`),
      ),
    );
    await expectOnlySerializationRejections(results);

    const acceptedQuantity = results.reduce((sum, result) => {
      if (result.status !== 'fulfilled' || result.value.kind !== 'CREATED') return sum;
      return sum + result.value.booking.items.reduce((itemSum, item) => itemSum + item.quantity, 0);
    }, 0);

    expect(acceptedQuantity).toBeGreaterThan(0);
    expect(acceptedQuantity).toBeLessThanOrEqual(5);

    const inventory = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketType.id },
    });
    expect(
      inventory.availableQuantity + inventory.reservedQuantity + inventory.soldQuantity,
    ).toBe(inventory.totalQuantity);
    expect(inventory.availableQuantity).toBeGreaterThanOrEqual(0);
    expect(inventory.reservedQuantity).toBeGreaterThanOrEqual(0);
  });

  it('releases an expired reservation once when several expiry workers race', async () => {
    const { ticketType } = await createEventAndTicket(3);
    const buyer = await createUser('ATTENDEE');
    const hold = await createHold(
      buyer.id,
      ticketType.id,
      2,
      'expiry',
      new Date(Date.now() + 60_000),
    );
    expect(hold.kind).toBe('CREATED');
    if (hold.kind !== 'CREATED') throw new Error('Expected a newly created booking');

    await prisma.booking.update({
      where: { id: hold.booking.id },
      data: { holdExpiresAt: new Date(Date.now() - 1) },
    });

    const concurrentRuns = await Promise.allSettled(
      Array.from({ length: 5 }, () => bookingRepository.expirePendingBookings(new Date(), 100)),
    );
    await expectOnlySerializationRejections(concurrentRuns);
    const retryCount = await bookingRepository.expirePendingBookings(new Date(), 100);
    const totalExpired =
      concurrentRuns.reduce(
        (sum, result) => sum + (result.status === 'fulfilled' ? result.value : 0),
        0,
      ) + retryCount;

    expect(totalExpired).toBe(1);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: hold.booking.id },
    });
    const inventory = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketType.id },
    });
    expect(booking.status).toBe('EXPIRED');
    expect(inventory.availableQuantity).toBe(3);
    expect(inventory.reservedQuantity).toBe(0);
    expect(inventory.soldQuantity).toBe(0);
  });

  it('fulfills one payment and issues one ticket set when the same Stripe webhook races', async () => {
    const { ticketType } = await createEventAndTicket(4, 900);
    const buyer = await createUser('ATTENDEE');
    const hold = await createHold(buyer.id, ticketType.id, 2, 'webhook');
    expect(hold.kind).toBe('CREATED');
    if (hold.kind !== 'CREATED') throw new Error('Expected a newly created booking');

    const payment = hold.booking.payments[0];
    if (!payment) throw new Error('Expected the initial payment record');

    const sessionId = `cs_phase16_${runId}`;
    const paymentIntentId = `pi_phase16_${runId}`;
    const eventId = `phase16-${runId}-checkout-completed`;
    webhookEventIds.push(eventId);
    notificationKeys.push(`booking-confirmed:${hold.booking.id}`);

    await prisma.payment.update({
      where: { id: payment.id },
      data: { stripeCheckoutSessionId: sessionId },
    });

    const session = {
      id: sessionId,
      object: 'checkout.session',
      status: 'complete',
      payment_status: 'paid',
      livemode: false,
      mode: 'payment',
      amount_total: hold.booking.totalAmount,
      currency: hold.booking.currency,
      client_reference_id: hold.booking.id,
      metadata: {
        bookingId: hold.booking.id,
        paymentId: payment.id,
      },
      payment_intent: paymentIntentId,
    } as unknown as Stripe.Checkout.Session;
    const event = {
      id: eventId,
      object: 'event',
      api_version: null,
      created: Math.floor(Date.now() / 1000),
      data: { object: session },
      livemode: false,
      pending_webhooks: 1,
      request: null,
      type: 'checkout.session.completed',
    } as unknown as Stripe.Event;

    const racing = await Promise.allSettled(
      Array.from({ length: 6 }, () => stripeWebhookRepository.processEvent(event)),
    );
    await expectOnlySerializationRejections(racing);
    const retry = await stripeWebhookRepository.processEvent(event);
    expect(['PAYMENT_CONFIRMED', 'DUPLICATE']).toContain(retry.outcome);

    const [booking, updatedPayment, tickets, inventory, outboxCount] = await Promise.all([
      prisma.booking.findUniqueOrThrow({ where: { id: hold.booking.id } }),
      prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }),
      prisma.issuedTicket.findMany({ where: { bookingItem: { bookingId: hold.booking.id } } }),
      prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } }),
      prisma.notificationOutbox.count({
        where: { dedupeKey: `booking-confirmed:${hold.booking.id}` },
      }),
    ]);

    expect(booking.status).toBe('CONFIRMED');
    expect(updatedPayment.status).toBe('SUCCEEDED');
    expect(updatedPayment.stripePaymentIntentId).toBe(paymentIntentId);
    expect(tickets).toHaveLength(2);
    expect(inventory.availableQuantity).toBe(2);
    expect(inventory.reservedQuantity).toBe(0);
    expect(inventory.soldQuantity).toBe(2);
    expect(outboxCount).toBe(1);
  });

  it('keeps database inventory counters balanced and rejects direct inconsistent writes', async () => {
    const { ticketType } = await createEventAndTicket(7);

    await expect(
      prisma.ticketType.update({
        where: { id: ticketType.id },
        data: { availableQuantity: { increment: 1 } },
      }),
    ).rejects.toMatchObject({ code: 'P2004' });

    const unchanged = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketType.id },
    });
    expect(unchanged.availableQuantity).toBe(7);
    expect(unchanged.reservedQuantity).toBe(0);
    expect(unchanged.soldQuantity).toBe(0);
  });

  it('prevents concurrent role changes from removing the final active Admin', async () => {
    const [firstAdmin, secondAdmin] = await Promise.all([
      createUser('ADMIN'),
      createUser('ADMIN'),
    ]);

    const results = await Promise.all([
      userRepository.changeUserRole(secondAdmin.id, 'ATTENDEE', { actorId: firstAdmin.id }),
      userRepository.changeUserRole(firstAdmin.id, 'ATTENDEE', { actorId: secondAdmin.id }),
    ]);

    const changed = results.filter((result) => result.kind === 'UPDATED');
    const protectedAdmin = results.filter((result) => result.kind === 'LAST_ACTIVE_ADMIN');
    expect(changed).toHaveLength(1);
    expect(protectedAdmin).toHaveLength(1);

    const activeAdmins = await prisma.user.count({
      where: { role: 'ADMIN', status: 'ACTIVE' },
    });
    expect(activeAdmins).toBeGreaterThanOrEqual(1);
  });

  it('rotates a refresh token at most once under concurrent requests', async () => {
    const user = await createUser('ATTENDEE');
    const oldTokenHash = `phase16-old-${runId}`;
    const familyId = `phase16-family-${runId}`;
    const now = new Date();
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: oldTokenHash,
        familyId,
        expiresAt: new Date(now.getTime() + 60 * 60_000),
      },
    });

    const attempts = await Promise.allSettled(
      Array.from({ length: 2 }, (_, index) =>
        authRepository.rotateRefreshToken({
          oldTokenId: '',
          oldTokenHash,
          newTokenHash: `phase16-next-${index}-${runId}`,
          userId: user.id,
          familyId,
          now,
          expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
        }),
      ),
    );

    // Resolve the actual primary key without relying on an implementation-generated UUID.
    const storedOld = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: oldTokenHash },
      select: { id: true },
    });
    // The first two calls intentionally use a non-matching ID and must not create descendants.
    expect(attempts.every((result) => result.status === 'fulfilled' && result.value === false)).toBe(
      true,
    );

    const realAttempts = await Promise.all([
      authRepository.rotateRefreshToken({
        oldTokenId: storedOld.id,
        oldTokenHash,
        newTokenHash: `phase16-real-next-a-${runId}`,
        userId: user.id,
        familyId,
        now: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
      }),
      authRepository.rotateRefreshToken({
        oldTokenId: storedOld.id,
        oldTokenHash,
        newTokenHash: `phase16-real-next-b-${runId}`,
        userId: user.id,
        familyId,
        now: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
      }),
    ]);

    expect(realAttempts.filter(Boolean)).toHaveLength(1);
    const activeFamilyTokens = await prisma.refreshToken.count({
      where: { familyId, revokedAt: null },
    });
    expect(activeFamilyTokens).toBe(1);
  });

  it('calculates the authoritative amount from database ticket prices and rejects mixed currency', async () => {
    const { event, ticketType } = await createEventAndTicket(10, 1_375);
    const buyer = await createUser('ATTENDEE');
    const created = await createHold(buyer.id, ticketType.id, 3, 'amount');
    expect(created.kind).toBe('CREATED');
    if (created.kind !== 'CREATED') throw new Error('Expected a new amount fixture');

    expect(created.booking.totalAmount).toBe(4_125);
    expect(created.booking.currency).toBe('usd');
    expect(created.booking.items[0]?.unitPriceSnapshot).toBe(1_375);
    expect(created.booking.items[0]?.lineTotal).toBe(4_125);
    expect(created.booking.payments[0]?.amount).toBe(4_125);

    const secondTicketType = await prisma.ticketType.create({
      data: {
        eventId: event.id,
        name: 'Different currency',
        priceAmount: 500,
        currency: 'eur',
        totalQuantity: 2,
        availableQuantity: 2,
        reservedQuantity: 0,
        soldQuantity: 0,
      },
    });
    ticketTypeIds.push(secondTicketType.id);

    const mismatchBuyer = await createUser('ATTENDEE');
    const mismatch = await createBooking(mismatchBuyer.id, [
      { ticketTypeId: ticketType.id, quantity: 1 },
      { ticketTypeId: secondTicketType.id, quantity: 1 },
    ]);

    expect(mismatch.kind).toBe('TICKET_TYPE_UNAVAILABLE');
  });
});

async function createBooking(
  buyerId: string,
  items: Array<{ ticketTypeId: string; quantity: number }>,
) {
  const now = new Date();
  return bookingRepository.createHold({
    buyerId,
    idempotencyKey: `phase16-${runId}-mixed-${randomUUID()}`,
    requestHash: createBookingRequestHash(items),
    bookingCode: generateBookingCode(),
    holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
    now,
    items,
  });
}
