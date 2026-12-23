import { randomBytes } from 'node:crypto';
import { NotificationType, Prisma } from '@prisma/client';
import Stripe from 'stripe';
import { env } from '../../../../configs/env.js';
import { prisma } from '../../../../database/prisma.js';
import { isPrismaError } from '../../../../utils/prisma.util.js';
import { enqueueNotification } from '../../../notification/notification.repository.js';

type WebhookOutcome =
  | 'PAYMENT_CONFIRMED'
  | 'PAYMENT_REVIEW'
  | 'BOOKING_EXPIRED'
  | 'BOOKING_CANCELLED'
  | 'PAYMENT_FAILED'
  | 'REFUND_CONFIRMED'
  | 'IGNORED'
  | 'DUPLICATE'
  | 'MODE_MISMATCH'
  | 'PAYMENT_NOT_FOUND'
  | 'PAYLOAD_MISMATCH'
  | 'AWAITING_ASYNC_PAYMENT';

type WebhookResult = { duplicate: boolean; outcome: WebhookOutcome };

type CheckoutSessionEvent =
  | Stripe.CheckoutSessionCompletedEvent
  | Stripe.CheckoutSessionAsyncPaymentSucceededEvent
  | Stripe.CheckoutSessionAsyncPaymentFailedEvent
  | Stripe.CheckoutSessionExpiredEvent;

const paymentInclude = {
  booking: {
    include: {
      buyer: {
        select: {
          name: true,
          email: true,
        },
      },
      items: {
        orderBy: [{ ticketTypeId: 'asc' as const }, { id: 'asc' as const }],
        include: {
          ticketType: {
            select: {
              eventId: true,
              event: {
                select: {
                  title: true,
                  startsAt: true,
                  venue: true,
                  city: true,
                  timezone: true,
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.PaymentInclude;

type PaymentWithBooking = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

export class StripeWebhookRepository {
  async processEvent(event: Stripe.Event, now = new Date()): Promise<WebhookResult> {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const webhookRecord = await tx.stripeWebhookEvent.create({
            data: {
              stripeEventId: event.id,
              eventType: event.type,
              processingStatus: 'RECEIVED',
            },
            select: { id: true },
          });

          let outcome: WebhookOutcome;
          if (event.livemode !== undefined && event.livemode !== this.expectedLiveMode()) {
            outcome = 'MODE_MISMATCH';
            await tx.stripeWebhookEvent.update({
              where: { id: webhookRecord.id },
              data: { processingStatus: 'FAILED' },
            });
            return { duplicate: false, outcome };
          }

          switch (event.type) {
            case 'checkout.session.completed':
            case 'checkout.session.async_payment_succeeded':
            case 'checkout.session.async_payment_failed':
            case 'checkout.session.expired':
              outcome = await this.processCheckoutSessionEvent(
                tx,
                event as CheckoutSessionEvent,
                now,
              );
              break;
            case 'payment_intent.payment_failed':
              outcome = await this.processPaymentIntentFailure(
                tx,
                event.data.object as Stripe.PaymentIntent,
              );
              break;
            case 'charge.refunded':
              outcome = await this.processChargeRefund(
                tx,
                event.data.object as Stripe.Charge,
                now,
              );
              break;
            default:
              outcome = 'IGNORED';
          }

          await tx.stripeWebhookEvent.update({
            where: { id: webhookRecord.id },
            data: {
              processingStatus: 'PROCESSED',
              processedAt: now,
            },
          });

          return { duplicate: false, outcome };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 15_000,
        },
      );
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        const existing = await prisma.stripeWebhookEvent.findUnique({
          where: { stripeEventId: event.id },
          select: { processingStatus: true },
        });

        if (existing?.processingStatus === 'PROCESSED') {
          return { duplicate: true, outcome: 'DUPLICATE' };
        }

        if (existing?.processingStatus === 'FAILED') {
          return { duplicate: true, outcome: 'DUPLICATE' };
        }
      }
      throw error;
    }
  }

  async reconcileCheckoutSession(
    session: Stripe.Checkout.Session,
    now = new Date(),
  ): Promise<WebhookResult> {
    if (session.status !== 'complete' && session.status !== 'expired') {
      return { duplicate: false, outcome: 'IGNORED' };
    }

    const baseEvent = {
      id: `reconcile_${session.id}_${session.status}_${session.payment_status}`,
      object: 'event' as const,
      api_version: null,
      created: Math.floor(now.getTime() / 1000),
      data: { object: session },
      livemode: session.livemode,
      pending_webhooks: 0,
      request: null,
    };

    const event: Stripe.Event =
      session.status === 'expired'
        ? { ...baseEvent, type: 'checkout.session.expired' }
        : { ...baseEvent, type: 'checkout.session.completed' };

    return this.processEvent(event, now);
  }

  async flagAmbiguousCheckoutForReview(
    paymentId: string,
    now = new Date(),
  ): Promise<boolean> {
    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { id: paymentId },
          include: paymentInclude,
        });

        if (
          !payment ||
          payment.status !== 'PENDING' ||
          payment.booking.status !== 'PENDING_PAYMENT' ||
          payment.stripeCheckoutSessionId ||
          !payment.checkoutCreationStartedAt ||
          (payment.booking.holdExpiresAt && payment.booking.holdExpiresAt > now)
        ) {
          return false;
        }

        const review = await tx.booking.updateMany({
          where: {
            id: payment.bookingId,
            status: 'PENDING_PAYMENT',
          },
          data: {
            status: 'PAYMENT_REVIEW',
            paymentReviewReason: 'CHECKOUT_CREATION_OUTCOME_UNKNOWN',
            paymentReviewAt: now,
            paymentReviewResolvedAt: null,
            holdExpiresAt: null,
          },
        });

        if (review.count !== 1) return false;

        await this.releaseReservedInventory(tx, payment.booking.items);

        await tx.auditLog.create({
          data: {
            actorId: null,
            action: 'STRIPE_CHECKOUT_CREATION_OUTCOME_UNKNOWN',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: {
              bookingId: payment.bookingId,
              checkoutCreationStartedAt: payment.checkoutCreationStartedAt.toISOString(),
              checkoutExpiresAt: payment.checkoutExpiresAt?.toISOString() ?? null,
              reason: 'Stripe idempotency retention window elapsed without a persisted Session ID',
            },
          },
        });

        return true;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      },
    );
  }

  private expectedLiveMode(): boolean {
    // Stripe event livemode is checked against the key mode by the webhook service.
    return env.STRIPE_MODE === 'live';
  }

  private async processCheckoutSessionEvent(
    tx: Prisma.TransactionClient,
    event: CheckoutSessionEvent,
    now: Date,
  ): Promise<WebhookOutcome> {
    const session = event.data.object as Stripe.Checkout.Session;
    const paymentId = session.metadata?.paymentId;
    const bookingId = session.metadata?.bookingId;

    if (!paymentId || !bookingId || session.client_reference_id !== bookingId) {
      return 'PAYLOAD_MISMATCH';
    }

    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: paymentInclude,
    });

    if (!payment) return 'PAYMENT_NOT_FOUND';

    const mismatch =
      payment.bookingId !== bookingId ||
      payment.booking.id !== bookingId ||
      payment.provider !== 'stripe' ||
      payment.amount !== session.amount_total ||
      payment.currency.toLowerCase() !== (session.currency ?? '').toLowerCase() ||
      session.mode !== 'payment' ||
      session.livemode !== (env.STRIPE_MODE === 'live') ||
      (payment.stripeCheckoutSessionId !== null &&
        payment.stripeCheckoutSessionId !== session.id) ||
      (payment.stripePaymentIntentId !== null &&
        payment.stripePaymentIntentId !== this.getPaymentIntentId(session.payment_intent));

    if (mismatch) {
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: 'STRIPE_WEBHOOK_PAYLOAD_MISMATCH',
          entityType: 'PAYMENT',
          entityId: payment.id,
          metadata: {
            stripeEventId: event.id,
            stripeSessionId: session.id,
            bookingId,
            expectedAmount: payment.amount,
            receivedAmount: session.amount_total,
            expectedCurrency: payment.currency,
            receivedCurrency: session.currency,
          },
        },
      });
      return 'PAYLOAD_MISMATCH';
    }

    if (
      (event.type === 'checkout.session.expired' && session.status !== 'expired') ||
      (event.type !== 'checkout.session.expired' && session.status !== 'complete')
    ) {
      return 'PAYLOAD_MISMATCH';
    }

    const paymentIntentId = this.getPaymentIntentId(session.payment_intent);
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        stripeCheckoutSessionId: session.id,
        ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
      },
    });

    if (event.type === 'checkout.session.expired') {
      return this.expirePendingBooking(tx, payment, 'Stripe Checkout Session expired');
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      return this.failPendingBooking(tx, payment, now, 'Stripe asynchronous payment failed');
    }

    const paymentSettled =
      session.payment_status === 'paid' ||
      (session.payment_status === 'no_payment_required' && payment.amount === 0);

    if (!paymentSettled) {
      return 'AWAITING_ASYNC_PAYMENT';
    }

    if (payment.status === 'SUCCEEDED') {
      if (payment.booking.status === 'CONFIRMED') return 'PAYMENT_CONFIRMED';
      if (payment.booking.status === 'PENDING_PAYMENT') {
        await this.releaseReservedInventory(tx, payment.booking.items);
        await tx.booking.update({
          where: { id: payment.booking.id },
          data: {
            status: 'PAYMENT_REVIEW',
            paymentReviewReason: 'PAYMENT_STATE_INCONSISTENT',
            paymentReviewAt: now,
            paymentReviewResolvedAt: null,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: null,
            action: 'PAYMENT_STATE_REQUIRES_REVIEW',
            entityType: 'BOOKING',
            entityId: payment.booking.id,
            metadata: { paymentId: payment.id, stripeEventId: event.id },
          },
        });
      }
      return 'PAYMENT_REVIEW';
    }

    return this.confirmOrReviewPayment(tx, payment, now);
  }

  private getPaymentIntentId(
    paymentIntent: string | Stripe.PaymentIntent | null,
  ): string | null {
    if (!paymentIntent) return null;
    return typeof paymentIntent === 'string' ? paymentIntent : paymentIntent.id;
  }

  private async confirmOrReviewPayment(
    tx: Prisma.TransactionClient,
    payment: PaymentWithBooking,
    now: Date,
  ): Promise<WebhookOutcome> {
    const booking = payment.booking;

    if (
      payment.status === 'REFUNDED' ||
      payment.status === 'REFUND_PENDING' ||
      booking.status === 'REFUNDED' ||
      booking.status === 'REFUND_PENDING' ||
      booking.status === 'COMPLETED'
    ) {
      return 'PAYMENT_REVIEW';
    }

    if (
      payment.status === 'PENDING' &&
      booking.status === 'PENDING_PAYMENT' &&
      booking.holdExpiresAt &&
      booking.holdExpiresAt > now
    ) {
      if (booking.items.length === 0) {
        throw new Error('Cannot fulfill a booking without booking items');
      }

      for (const item of booking.items) {
        const moved = await tx.ticketType.updateMany({
          where: {
            id: item.ticketTypeId,
            eventId: item.ticketType.eventId,
            reservedQuantity: { gte: item.quantity },
          },
          data: {
            reservedQuantity: { decrement: item.quantity },
            soldQuantity: { increment: item.quantity },
          },
        });

        if (moved.count !== 1) {
          throw new Error('Reserved inventory invariant violated during payment fulfillment');
        }
      }

      const tickets = booking.items.flatMap((item) =>
        Array.from({ length: item.quantity }, () => ({
          ticketCode: randomBytes(32).toString('hex'),
          bookingItemId: item.id,
          eventId: item.ticketType.eventId,
          ownerId: booking.buyerId,
        })),
      );

      await tx.issuedTicket.createMany({ data: tickets });

      const confirmed = await tx.booking.updateMany({
        where: { id: booking.id, status: 'PENDING_PAYMENT', holdExpiresAt: { gt: now } },
        data: { status: 'CONFIRMED' },
      });
      if (confirmed.count !== 1) {
        throw new Error('Booking state changed during payment fulfillment');
      }

      const paid = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
        data: { status: 'SUCCEEDED', failureReason: null },
      });
      if (paid.count !== 1) {
        throw new Error('Payment state changed during successful fulfillment');
      }

      await enqueueNotification(tx, {
        dedupeKey: `booking-confirmed:${booking.id}`,
        type: NotificationType.BOOKING_CONFIRMED,
        recipientEmail: booking.buyer.email,
        payload: {
          bookingCode: booking.bookingCode,
          buyerName: booking.buyer.name,
          events: [
            ...new Map(
              booking.items.map((item) => [
                item.ticketType.eventId,
                {
                  title: item.ticketType.event.title,
                  startsAt: item.ticketType.event.startsAt.toISOString(),
                  venue: item.ticketType.event.venue,
                  city: item.ticketType.event.city,
                  timezone: item.ticketType.event.timezone,
                },
              ]),
            ).values(),
          ],
          ticketCount: tickets.length,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: booking.buyerId,
          action: 'BOOKING_PAYMENT_CONFIRMED',
          entityType: 'BOOKING',
          entityId: booking.id,
          metadata: {
            paymentId: payment.id,
            stripeCheckoutSessionId: payment.stripeCheckoutSessionId,
            issuedTicketCount: tickets.length,
            totalAmount: payment.amount,
            currency: payment.currency,
          },
        },
      });

      return 'PAYMENT_CONFIRMED';
    }

    if (booking.status === 'PENDING_PAYMENT') {
      await this.releaseReservedInventory(tx, booking.items);
    }

    const review = await tx.booking.updateMany({
      where: {
        id: booking.id,
        status: { in: ['PENDING_PAYMENT', 'EXPIRED', 'CANCELLED'] },
      },
      data: {
        status: 'PAYMENT_REVIEW',
        paymentReviewReason: 'LATE_PAYMENT_AFTER_RELEASE',
        paymentReviewAt: now,
        paymentReviewResolvedAt: null,
      },
    });

    const paid = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'SUCCEEDED', failureReason: null },
    });

    if (paid.count !== 1 && payment.status !== 'SUCCEEDED') {
      throw new Error('Payment state changed while recording a late successful payment');
    }

    if (review.count === 1 || paid.count === 1) {
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: 'LATE_PAYMENT_REQUIRES_REVIEW',
          entityType: 'BOOKING',
          entityId: booking.id,
          metadata: {
            paymentId: payment.id,
            stripeCheckoutSessionId: payment.stripeCheckoutSessionId,
            previousBookingStatus: booking.status,
            reason: booking.paymentReviewReason ?? 'LATE_PAYMENT_AFTER_RELEASE',
            amount: payment.amount,
            currency: payment.currency,
          },
        },
      });
    }

    return 'PAYMENT_REVIEW';
  }

  private async expirePendingBooking(
    tx: Prisma.TransactionClient,
    payment: PaymentWithBooking,
    reason: string,
  ): Promise<WebhookOutcome> {
    const booking = payment.booking;
    if (booking.status !== 'PENDING_PAYMENT' || payment.status !== 'PENDING') {
      return 'IGNORED';
    }

    await this.releaseReservedInventory(tx, booking.items);
    const updated = await tx.booking.updateMany({
      where: { id: booking.id, status: 'PENDING_PAYMENT' },
      data: { status: 'EXPIRED' },
    });
    if (updated.count !== 1) throw new Error('Booking state changed during expiry processing');

    const expiredPayment = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'EXPIRED', failureReason: reason },
    });
    if (expiredPayment.count !== 1) {
      throw new Error('Payment state changed during Checkout expiry processing');
    }

    await tx.auditLog.create({
      data: {
        actorId: null,
        action: 'BOOKING_EXPIRED',
        entityType: 'BOOKING',
        entityId: booking.id,
        metadata: { paymentId: payment.id, reason, source: 'STRIPE_WEBHOOK' },
      },
    });

    return 'BOOKING_EXPIRED';
  }

  private async failPendingBooking(
    tx: Prisma.TransactionClient,
    payment: PaymentWithBooking,
    now: Date,
    reason: string,
  ): Promise<WebhookOutcome> {
    const booking = payment.booking;
    if (booking.status !== 'PENDING_PAYMENT' || payment.status !== 'PENDING') {
      return 'IGNORED';
    }

    const expired = !booking.holdExpiresAt || booking.holdExpiresAt <= now;
    await this.releaseReservedInventory(tx, booking.items);

    const nextBookingStatus = expired ? 'EXPIRED' : 'CANCELLED';
    const nextPaymentStatus = expired ? 'EXPIRED' : 'FAILED';

    const updated = await tx.booking.updateMany({
      where: { id: booking.id, status: 'PENDING_PAYMENT' },
      data: { status: nextBookingStatus },
    });
    if (updated.count !== 1) throw new Error('Booking state changed during failed payment processing');

    const failedPayment = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: nextPaymentStatus, failureReason: reason },
    });
    if (failedPayment.count !== 1) {
      throw new Error('Payment state changed during failed Checkout processing');
    }

    await tx.auditLog.create({
      data: {
        actorId: null,
        action: expired ? 'BOOKING_EXPIRED' : 'BOOKING_PAYMENT_FAILED',
        entityType: 'BOOKING',
        entityId: booking.id,
        metadata: { paymentId: payment.id, reason, source: 'STRIPE_WEBHOOK' },
      },
    });

    return expired ? 'BOOKING_EXPIRED' : 'BOOKING_CANCELLED';
  }

  private async releaseReservedInventory(
    tx: Prisma.TransactionClient,
    items: PaymentWithBooking['booking']['items'],
  ): Promise<void> {
    for (const item of items) {
      const released = await tx.ticketType.updateMany({
        where: {
          id: item.ticketTypeId,
          reservedQuantity: { gte: item.quantity },
        },
        data: {
          reservedQuantity: { decrement: item.quantity },
          availableQuantity: { increment: item.quantity },
        },
      });

      if (released.count !== 1) {
        throw new Error('Reserved inventory invariant violated during webhook release');
      }
    }
  }

  private async processPaymentIntentFailure(
    tx: Prisma.TransactionClient,
    intent: Stripe.PaymentIntent,
  ): Promise<WebhookOutcome> {
    const payment = await tx.payment.findFirst({
      where: {
        OR: [
          { stripePaymentIntentId: intent.id },
          ...(intent.metadata?.paymentId ? [{ id: intent.metadata.paymentId }] : []),
        ],
      },
      select: { id: true, status: true, amount: true, currency: true },
    });

    if (!payment) return 'PAYMENT_NOT_FOUND';
    if (payment.status !== 'PENDING') return 'IGNORED';
    if (
      payment.amount !== intent.amount ||
      payment.currency.toLowerCase() !== intent.currency.toLowerCase()
    ) {
      return 'PAYLOAD_MISMATCH';
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        failureReason: intent.last_payment_error?.message?.slice(0, 2_000) ??
          'Stripe PaymentIntent reported a failed payment',
      },
    });

    return 'PAYMENT_FAILED';
  }

  private async processChargeRefund(
    tx: Prisma.TransactionClient,
    charge: Stripe.Charge,
    now: Date,
  ): Promise<WebhookOutcome> {
    const paymentIntentId = this.getPaymentIntentId(charge.payment_intent);
    if (!paymentIntentId) return 'PAYMENT_NOT_FOUND';

    const payment = await tx.payment.findUnique({
      where: { stripePaymentIntentId: paymentIntentId },
      include: paymentInclude,
    });

    if (!payment) return 'PAYMENT_NOT_FOUND';
    if (
      charge.amount !== payment.amount ||
      charge.currency.toLowerCase() !== payment.currency.toLowerCase()
    ) {
      return 'PAYLOAD_MISMATCH';
    }

    if (charge.amount_refunded < payment.amount || !charge.refunded) {
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: 'PARTIAL_REFUND_REQUIRES_REVIEW',
          entityType: 'PAYMENT',
          entityId: payment.id,
          metadata: {
            stripeChargeId: charge.id,
            amount: charge.amount,
            amountRefunded: charge.amount_refunded,
            expectedAmount: payment.amount,
          },
        },
      });
      return 'IGNORED';
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'REFUNDED' },
    });

    if (payment.booking.status === 'PENDING_PAYMENT') {
      await this.releaseReservedInventory(tx, payment.booking.items);
    }

    if (
      payment.booking.status !== 'REFUNDED'
    ) {
      await tx.booking.update({
        where: { id: payment.booking.id },
        data: {
          status: 'REFUNDED',
          paymentReviewResolvedAt: now,
        },
      });
      await tx.issuedTicket.updateMany({
        where: {
          bookingItem: { is: { bookingId: payment.booking.id } },
          status: 'ACTIVE',
        },
        data: { status: 'CANCELLED' },
      });
    }

    await enqueueNotification(tx, {
      dedupeKey: `refund-confirmed:${payment.booking.id}`,
      type: NotificationType.REFUND_CONFIRMED,
      recipientEmail: payment.booking.buyer.email,
      payload: {
        bookingCode: payment.booking.bookingCode,
        buyerName: payment.booking.buyer.name,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: null,
        action: 'PAYMENT_REFUND_CONFIRMED',
        entityType: 'PAYMENT',
        entityId: payment.id,
        metadata: {
          stripeChargeId: charge.id,
          amountRefunded: charge.amount_refunded,
          currency: charge.currency,
        },
      },
    });

    return 'REFUND_CONFIRMED';
  }
}

export const stripeWebhookRepository = new StripeWebhookRepository();
