import Stripe from 'stripe';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import { paymentAdminRepository } from './payment.admin.repository.js';
import type { AdminPaymentListQuery } from './payment.admin.validation.js';
import { stripeGateway } from './gateways/stripe/stripe.gateway.js';
import { getStripeClient } from './gateways/stripe/stripe.client.js';

export class PaymentAdminService {
  listPayments(query: AdminPaymentListQuery) {
    return paymentAdminRepository.listPayments(query);
  }

  async getPaymentReviewBooking(bookingId: string) {
    const booking = await paymentAdminRepository.findPaymentReviewBooking(bookingId);
    if (!booking) throw ApiError.notFound('Payment review booking not found');
    return {
      ...booking,
      payments: booking.payments.map((payment) => ({
        id: payment.id,
        provider: payment.provider,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        createdAt: payment.createdAt,
      })),
    };
  }

  async requestFullRefund(
    bookingId: string,
    actorId: string,
    reason: string,
    ipAddress?: string,
  ) {
    // Validate Stripe configuration before moving any database state to REFUND_PENDING.
    getStripeClient();

    let claim: Awaited<ReturnType<typeof paymentAdminRepository.claimFullRefund>>;
    try {
      claim = await paymentAdminRepository.claimFullRefund(
        bookingId,
        actorId,
        reason,
        ipAddress,
      );
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.serviceUnavailable(
          'Refund state changed concurrently. Retry the same refund request safely',
        );
      }
      throw error;
    }

    if (claim.kind === 'NOT_FOUND') throw ApiError.notFound('Booking not found');
    if (claim.kind === 'NOT_REVIEWABLE') {
      throw ApiError.conflict('Only a PAYMENT_REVIEW booking can be refunded');
    }
    if (claim.kind === 'PAYMENT_NOT_REFUNDABLE') {
      throw ApiError.conflict('Booking does not have one refundable Stripe payment');
    }

    let refund: Stripe.Refund;
    try {
      refund = await stripeGateway.createFullRefund(
        claim.paymentIntentId,
        { bookingId, paymentId: claim.paymentId },
        `admin-booking-refund-${bookingId}`,
      );
    } catch (error) {
      if (stripeGateway.isDefinitiveRequestError(error)) {
        await paymentAdminRepository.revertFailedRefundClaim(
          bookingId,
          claim.paymentId,
          actorId,
          error instanceof Error ? error.name : 'STRIPE_REQUEST_REJECTED',
        );
      } else {
        logger.error(
          { err: error, bookingId, paymentId: claim.paymentId },
          'Stripe refund request outcome is unknown; refund remains pending for idempotent retry',
        );
      }
      throw ApiError.serviceUnavailable(
        'Stripe refund could not be confirmed. The booking remains in refund processing; retry safely',
      );
    }

    await paymentAdminRepository.recordRefundProviderReference(
      bookingId,
      claim.paymentId,
      refund.id,
      refund.status ?? 'unknown',
    );

    if (refund.status === 'failed' || refund.status === 'canceled') {
      await paymentAdminRepository.revertFailedRefundClaim(
        bookingId,
        claim.paymentId,
        actorId,
        `STRIPE_REFUND_${refund.status.toUpperCase()}`,
      );
      throw ApiError.conflict('Stripe did not accept the refund');
    }

    return {
      bookingId,
      bookingStatus: 'REFUND_PENDING' as const,
      paymentStatus: 'REFUND_PENDING' as const,
    };
  }
}

export const paymentAdminService = new PaymentAdminService();
