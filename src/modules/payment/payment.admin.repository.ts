import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type { AdminPaymentListQuery } from './payment.admin.validation.js';

const adminPaymentSelect = {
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
      paymentReviewReason: true,
      paymentReviewAt: true,
      buyer: { select: { id: true, name: true, email: true } },
      items: {
        orderBy: [{ id: 'asc' }],
        select: {
          ticketNameSnapshot: true,
          quantity: true,
          lineTotal: true,
          ticketType: {
            select: { event: { select: { id: true, title: true, startsAt: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.PaymentSelect;

const paymentReviewBookingSelect = {
  id: true,
  bookingCode: true,
  status: true,
  totalAmount: true,
  currency: true,
  paymentReviewReason: true,
  paymentReviewAt: true,
  paymentReviewResolvedAt: true,
  createdAt: true,
  updatedAt: true,
  buyer: { select: { id: true, name: true, email: true } },
  items: {
    orderBy: [{ id: 'asc' }],
    select: {
      id: true,
      ticketNameSnapshot: true,
      quantity: true,
      unitPriceSnapshot: true,
      lineTotal: true,
      ticketType: { select: { event: { select: { id: true, title: true, startsAt: true } } } },
    },
  },
  payments: {
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      provider: true,
      status: true,
      amount: true,
      currency: true,
      stripePaymentIntentId: true,
      createdAt: true,
    },
  },
} satisfies Prisma.BookingSelect;

type PaymentReviewBooking = Prisma.BookingGetPayload<{
  select: typeof paymentReviewBookingSelect;
}>;

export type RefundClaimResult =
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_REVIEWABLE' }
  | { kind: 'PAYMENT_NOT_REFUNDABLE' }
  | {
      kind: 'UPDATED' | 'ALREADY_PENDING';
      booking: PaymentReviewBooking;
      paymentId: string;
      paymentIntentId: string;
    };

export class PaymentAdminRepository {
  async listPayments(query: AdminPaymentListQuery) {
    const where: Prisma.PaymentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
      ...(query.minAmount !== undefined || query.maxAmount !== undefined
        ? {
            amount: {
              ...(query.minAmount !== undefined ? { gte: query.minAmount } : {}),
              ...(query.maxAmount !== undefined ? { lte: query.maxAmount } : {}),
            },
          }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                booking: {
                  is: { bookingCode: { contains: query.search, mode: 'insensitive' } },
                },
              },
              {
                booking: {
                  is: {
                    buyer: { is: { name: { contains: query.search, mode: 'insensitive' } } },
                  },
                },
              },
              {
                booking: {
                  is: {
                    buyer: { is: { email: { contains: query.search, mode: 'insensitive' } } },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [data, totalItems] = await prisma.$transaction([
      prisma.payment.findMany({
        where,
        select: adminPaymentSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: getPaginationOffset(query.page, query.pageSize),
        take: query.pageSize,
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  findPaymentReviewBooking(bookingId: string): Promise<PaymentReviewBooking | null> {
    return prisma.booking.findFirst({
      where: { id: bookingId, status: 'PAYMENT_REVIEW' },
      select: paymentReviewBookingSelect,
    });
  }

  async claimFullRefund(
    bookingId: string,
    actorId: string,
    reason: string,
    ipAddress?: string,
  ): Promise<RefundClaimResult> {
    return prisma.$transaction(
      async (tx) => {
        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
          select: paymentReviewBookingSelect,
        });

        if (!booking) return { kind: 'NOT_FOUND' };
        if (booking.status === 'REFUND_PENDING') {
          const pendingPayment = booking.payments.find(
            (payment) => payment.status === 'REFUND_PENDING',
          );
          if (!pendingPayment?.stripePaymentIntentId) return { kind: 'PAYMENT_NOT_REFUNDABLE' };
          return {
            kind: 'ALREADY_PENDING',
            booking,
            paymentId: pendingPayment.id,
            paymentIntentId: pendingPayment.stripePaymentIntentId,
          };
        }
        if (booking.status !== 'PAYMENT_REVIEW') return { kind: 'NOT_REVIEWABLE' };

        const succeededPayments = booking.payments.filter(
          (payment) => payment.status === 'SUCCEEDED',
        );
        if (succeededPayments.length !== 1) return { kind: 'PAYMENT_NOT_REFUNDABLE' };
        const payment = succeededPayments[0]!;
        if (payment.provider !== 'stripe' || !payment.stripePaymentIntentId) {
          return { kind: 'PAYMENT_NOT_REFUNDABLE' };
        }

        const bookingChanged = await tx.booking.updateMany({
          where: { id: bookingId, status: 'PAYMENT_REVIEW' },
          data: { status: 'REFUND_PENDING' },
        });
        if (bookingChanged.count !== 1) return { kind: 'NOT_REVIEWABLE' };

        const paymentChanged = await tx.payment.updateMany({
          where: { id: payment.id, bookingId, status: 'SUCCEEDED' },
          data: { status: 'REFUND_PENDING' },
        });
        if (paymentChanged.count !== 1) {
          throw new Error('Payment state changed while claiming refund');
        }

        await tx.auditLog.create({
          data: {
            actorId,
            action: 'ADMIN_REFUND_REQUESTED',
            entityType: 'BOOKING',
            entityId: bookingId,
            ipAddress,
            metadata: {
              paymentId: payment.id,
              reason,
              amount: payment.amount,
              currency: payment.currency,
            },
          },
        });

        const updatedBooking = await tx.booking.findUniqueOrThrow({
          where: { id: bookingId },
          select: paymentReviewBookingSelect,
        });

        return {
          kind: 'UPDATED',
          booking: updatedBooking,
          paymentId: payment.id,
          paymentIntentId: payment.stripePaymentIntentId,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      },
    );
  }

  async recordRefundProviderReference(
    bookingId: string,
    paymentId: string,
    refundId: string,
    refundStatus: string,
  ): Promise<void> {
    const auditRecords = await prisma.auditLog.findMany({
      where: {
        action: 'ADMIN_REFUND_REQUESTED',
        entityType: 'BOOKING',
        entityId: bookingId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select: { id: true, metadata: true },
    });

    const audit = auditRecords.find((record) => {
      if (
        !record.metadata ||
        typeof record.metadata !== 'object' ||
        Array.isArray(record.metadata)
      ) {
        return false;
      }
      return (record.metadata as Prisma.JsonObject).paymentId === paymentId;
    });

    if (!audit) return;

    const existingMetadata =
      audit.metadata && typeof audit.metadata === 'object' && !Array.isArray(audit.metadata)
        ? (audit.metadata as Prisma.JsonObject)
        : {};

    await prisma.auditLog.update({
      where: { id: audit.id },
      data: {
        metadata: {
          ...existingMetadata,
          stripeRefundId: refundId,
          stripeRefundStatus: refundStatus,
        },
      },
    });
  }

  async revertFailedRefundClaim(
    bookingId: string,
    paymentId: string,
    actorId: string,
    failureCode: string,
  ): Promise<void> {
    await prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.updateMany({
          where: { id: paymentId, bookingId, status: 'REFUND_PENDING' },
          data: { status: 'SUCCEEDED' },
        });
        const booking = await tx.booking.updateMany({
          where: { id: bookingId, status: 'REFUND_PENDING' },
          data: { status: 'PAYMENT_REVIEW' },
        });

        if (payment.count !== booking.count) {
          throw new Error('Booking and payment refund states became inconsistent');
        }

        if (payment.count === 1) {
          await tx.auditLog.create({
            data: {
              actorId,
              action: 'ADMIN_REFUND_REQUEST_FAILED',
              entityType: 'BOOKING',
              entityId: bookingId,
              metadata: { paymentId, failureCode },
            },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}

export const paymentAdminRepository = new PaymentAdminRepository();
