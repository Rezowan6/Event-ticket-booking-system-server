import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type { PaymentListQuery } from './payment.interface.js';

const checkoutContextSelect = {
  id: true,
  buyerId: true,
  status: true,
  totalAmount: true,
  currency: true,
  holdExpiresAt: true,
  createdAt: true,
  buyer: {
    select: {
      email: true,
      name: true,
    },
  },
  items: {
    orderBy: [{ ticketTypeId: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      ticketNameSnapshot: true,
      eventTitleSnapshot: true,
      unitPriceSnapshot: true,
      quantity: true,
      lineTotal: true,
      ticketType: {
        select: {
          event: {
            select: {
              title: true,
              venue: true,
              startsAt: true,
            },
          },
        },
      },
    },
  },
  payments: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      status: true,
      amount: true,
      currency: true,
      stripeCheckoutSessionId: true,
      stripeCheckoutSessionUrl: true,
      stripePaymentIntentId: true,
      checkoutCreationStartedAt: true,
      checkoutExpiresAt: true,
      checkoutSuccessUrl: true,
      checkoutCancelUrl: true,
    },
  },
} satisfies Prisma.BookingSelect;

export type CheckoutContext = Prisma.BookingGetPayload<{
  select: typeof checkoutContextSelect;
}>;

export interface CheckoutSessionCreationClaim {
  expiresAt: Date;
  successUrl: string;
  cancelUrl: string;
}

export interface PersistStripeCheckoutInput {
  bookingId: string;
  paymentId: string;
  sessionId: string;
  sessionUrl: string;
  paymentIntentId: string | null;
  expiresAt: Date;
}

const attendeePaymentSelect = {
  id: true,
  provider: true,
  status: true,
  amount: true,
  currency: true,
  createdAt: true,
  updatedAt: true,
  booking: {
    select: {
      id: true,
      bookingCode: true,
      status: true,
      createdAt: true,
      items: {
        orderBy: [{ ticketTypeId: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          ticketNameSnapshot: true,
          quantity: true,
          lineTotal: true,
          ticketType: {
            select: {
              event: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  startsAt: true,
                  venue: true,
                  city: true,
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.PaymentSelect;

class CheckoutClaimLostError extends Error {}

export class PaymentRepository {
  async listMine(buyerId: string, query: PaymentListQuery) {
    const where: Prisma.PaymentWhereInput = {
      booking: { is: { buyerId } },
    };
    const skip = getPaginationOffset(query.page, query.pageSize);

    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.payment.findMany({
          where,
          select: attendeePaymentSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take: query.pageSize,
        }),
        prisma.payment.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  findCheckoutContext(bookingId: string, buyerId: string): Promise<CheckoutContext | null> {
    return prisma.booking.findFirst({
      where: {
        id: bookingId,
        buyerId,
      },
      select: checkoutContextSelect,
    });
  }

  /**
   * Return only minimal, non-sensitive booking details.
   * The Stripe Checkout Session must match both bookingId and sessionId.
   */
  findCheckoutReturnContext(bookingId: string, sessionId: string) {
    return prisma.payment.findFirst({
      where: {
        bookingId,
        stripeCheckoutSessionId: sessionId,
        provider: 'stripe',
      },

      select: {
        id: true,
        status: true,
        amount: true,
        currency: true,
        stripeReconciledAt: true,

        booking: {
          select: {
            id: true,
            bookingCode: true,
            status: true,
            totalAmount: true,
            currency: true,
          },
        },
      },
    });
  }

  async beginCheckoutSessionCreation(input: {
    bookingId: string;
    buyerId: string;
    paymentId: string;
    now: Date;
    expiresAt: Date;
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSessionCreationClaim | null> {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const currentPayment = await tx.payment.findUnique({
            where: { id: input.paymentId },
            select: {
              status: true,
              stripeCheckoutSessionId: true,
              checkoutCreationStartedAt: true,
              checkoutExpiresAt: true,
              checkoutSuccessUrl: true,
              checkoutCancelUrl: true,
            },
          });

          if (
            !currentPayment ||
            currentPayment.status !== 'PENDING' ||
            currentPayment.stripeCheckoutSessionId
          ) {
            return null;
          }

          const checkoutExpiresAt = currentPayment.checkoutExpiresAt ?? input.expiresAt;
          const checkoutSuccessUrl = currentPayment.checkoutSuccessUrl ?? input.successUrl;
          const checkoutCancelUrl = currentPayment.checkoutCancelUrl ?? input.cancelUrl;
          const booking = await tx.booking.updateMany({
            where: {
              id: input.bookingId,
              buyerId: input.buyerId,
              status: 'PENDING_PAYMENT',
              holdExpiresAt: { gt: input.now },
            },
            data: {
              holdExpiresAt: checkoutExpiresAt,
            },
          });

          if (booking.count !== 1) return null;

          const payment = await tx.payment.updateMany({
            where: {
              id: input.paymentId,
              bookingId: input.bookingId,
              status: 'PENDING',
              stripeCheckoutSessionId: null,
            },
            data: {
              checkoutCreationStartedAt: currentPayment.checkoutCreationStartedAt ?? input.now,
              checkoutExpiresAt,
              checkoutSuccessUrl,
              checkoutCancelUrl,
            },
          });

          if (payment.count !== 1) {
            throw new CheckoutClaimLostError('Checkout payment claim was lost');
          }

          return {
            expiresAt: checkoutExpiresAt,
            successUrl: checkoutSuccessUrl,
            cancelUrl: checkoutCancelUrl,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 10_000,
        },
      );
    } catch (error) {
      if (error instanceof CheckoutClaimLostError) return null;
      throw error;
    }
  }

  async listStripeReconciliationCandidates(now: Date, staleBefore: Date, batchSize: number) {
    return prisma.payment.findMany({
      where: {
        status: 'PENDING',
        checkoutCreationStartedAt: { not: null },
        booking: { is: { status: 'PENDING_PAYMENT' } },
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
      },
      select: {
        id: true,
        bookingId: true,
        stripeCheckoutSessionId: true,
        checkoutCreationStartedAt: true,
        checkoutExpiresAt: true,
        stripeReconciliationAttempts: true,
        booking: {
          select: {
            buyerId: true,
            holdExpiresAt: true,
          },
        },
      },
      orderBy: [{ stripeReconciliationNextAt: 'asc' }, { updatedAt: 'asc' }, { id: 'asc' }],
      take: batchSize,
    });
  }

  async markStripeReconciled(paymentId: string, now: Date, nextAt: Date): Promise<void> {
    await prisma.payment.updateMany({
      where: { id: paymentId, status: 'PENDING' },
      data: {
        stripeReconciledAt: now,
        stripeReconciliationAttempts: 0,
        stripeReconciliationNextAt: nextAt,
      },
    });
  }

  async markStripeReconciliationFailed(paymentId: string, nextAt: Date): Promise<void> {
    await prisma.payment.updateMany({
      where: { id: paymentId, status: 'PENDING' },
      data: {
        stripeReconciliationAttempts: { increment: 1 },
        stripeReconciliationNextAt: nextAt,
      },
    });
  }

  async persistCheckoutSession(input: PersistStripeCheckoutInput): Promise<void> {
    await prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.updateMany({
          where: {
            id: input.paymentId,
            bookingId: input.bookingId,
            status: 'PENDING',
            OR: [{ stripeCheckoutSessionId: null }, { stripeCheckoutSessionId: input.sessionId }],
          },
          data: {
            stripeCheckoutSessionId: input.sessionId,
            stripeCheckoutSessionUrl: input.sessionUrl,
            stripePaymentIntentId: input.paymentIntentId,
            checkoutExpiresAt: input.expiresAt,
          },
        });

        if (payment.count !== 1) {
          const existing = await tx.payment.findUnique({
            where: { id: input.paymentId },
            select: {
              status: true,
              stripeCheckoutSessionId: true,
              stripeCheckoutSessionUrl: true,
            },
          });

          if (
            existing?.status !== 'PENDING' ||
            existing.stripeCheckoutSessionId !== input.sessionId ||
            existing.stripeCheckoutSessionUrl !== input.sessionUrl
          ) {
            throw new Error('Payment state changed while saving Stripe Checkout Session');
          }
        }

        const booking = await tx.booking.updateMany({
          where: {
            id: input.bookingId,
            status: 'PENDING_PAYMENT',
          },
          data: {
            holdExpiresAt: input.expiresAt,
          },
        });

        if (booking.count !== 1) {
          throw new Error('Booking state changed while saving Stripe Checkout Session');
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      },
    );
  }
}

export const paymentRepository = new PaymentRepository();
