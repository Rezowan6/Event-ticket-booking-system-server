import Stripe from 'stripe';
import { env } from '../../configs/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { IDEMPOTENCY_RETRY_WINDOW_MS } from '../../utils/idempotency.util.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import { bookingRepository } from '../booking/booking.repository.js';
import { isBookingHoldExpired } from '../booking/booking.policy.js';
import { getStripeClient } from './gateways/stripe/stripe.client.js';
import { stripeGateway } from './gateways/stripe/stripe.gateway.js';
import { stripeWebhookRepository } from './gateways/stripe/stripe.webhook.repository.js';
import { paymentRepository } from './payment.repository.js';
import type { PaymentListQuery } from './payment.interface.js';

const STRIPE_MAX_SESSION_MINUTES = 24 * 60;

export interface CreateBookingCheckoutResult {
  checkoutUrl: string;
  checkoutExpiresAt: Date;
}

export class PaymentService {
  listMyPayments(buyerId: string, query: PaymentListQuery) {
    return paymentRepository.listMine(buyerId, query);
  }

  /**
   * Public checkout return verification.
   *
   * Security:
   * 1. Booking ID and Stripe session ID must exist in our database.
   * 2. Retrieve the session directly from Stripe.
   * 3. Verify Stripe metadata, amount, currency and mode.
   * 4. Reconcile payment using existing webhook processing logic.
   * 5. Return only minimal public booking status.
   */
  async getCheckoutReturnStatus(bookingId: string, sessionId: string) {
    const payment = await paymentRepository.findCheckoutReturnContext(bookingId, sessionId);

    if (!payment) {
      throw ApiError.notFound('Checkout result not found');
    }

    const now = new Date();

    // Do not repeatedly call Stripe on every browser poll.
    // Recheck at most once every 15 seconds while payment is pending.
    const needsStripeVerification =
      payment.status === 'PENDING' &&
      (!payment.stripeReconciledAt ||
        now.getTime() - payment.stripeReconciledAt.getTime() >= 15_000);

    if (needsStripeVerification) {
      let session: Stripe.Checkout.Session;

      try {
        session = await stripeGateway.retrieveCheckoutSession(sessionId);
      } catch (error) {
        logger.error(
          {
            err: error,
            bookingId,
          },
          'Unable to retrieve Stripe Checkout Session for return verification',
        );

        throw ApiError.serviceUnavailable(
          'Payment verification is temporarily unavailable. Please retry shortly.',
        );
      }

      // Never trust bookingId or payment status from browser.
      // Verify the actual session returned by Stripe.
      const sessionMatches =
        session.id === sessionId &&
        session.metadata?.bookingId === bookingId &&
        session.metadata?.paymentId === payment.id &&
        session.client_reference_id === bookingId &&
        session.mode === 'payment' &&
        session.livemode === (env.STRIPE_MODE === 'live') &&
        session.amount_total === payment.amount &&
        (session.currency ?? '').toLowerCase() === payment.currency.toLowerCase();

      if (!sessionMatches) {
        logger.warn(
          {
            bookingId,
            sessionMode: session.mode,
          },
          'Stripe Checkout return session did not match local payment',
        );

        throw ApiError.notFound('Checkout result not found');
      }

      // Reuse the existing trusted Stripe reconciliation pipeline.
      // Redirecting to success never directly confirms a booking.
      if (session.status === 'complete' || session.status === 'expired') {
        const result = await stripeWebhookRepository.reconcileCheckoutSession(session, now);

        if (
          result.outcome === 'PAYLOAD_MISMATCH' ||
          result.outcome === 'MODE_MISMATCH' ||
          result.outcome === 'PAYMENT_NOT_FOUND'
        ) {
          logger.error(
            {
              bookingId,
              outcome: result.outcome,
            },
            'Stripe checkout return reconciliation failed',
          );

          throw ApiError.serviceUnavailable(
            'Payment could not be safely reconciled. Please contact support.',
          );
        }
      }

      // Prevent excessive Stripe API requests from the polling client.
      await paymentRepository.markStripeReconciled(
        payment.id,
        now,
        new Date(now.getTime() + 15_000),
      );
    }

    // Fetch the latest state after reconciliation.
    const latest = await paymentRepository.findCheckoutReturnContext(bookingId, sessionId);

    if (!latest) {
      throw ApiError.notFound('Checkout result not found');
    }

    return {
      bookingId: latest.booking.id,
      bookingCode: latest.booking.bookingCode,
      status: latest.booking.status,
      totalAmount: latest.booking.totalAmount,
      currency: latest.booking.currency,
      paymentStatus: latest.status,
    };
  }

  assertConfigured(): void {
    getStripeClient();

    if (env.STRIPE_CHECKOUT_SESSION_MINUTES < 35) {
      throw ApiError.serviceUnavailable(
        'STRIPE_CHECKOUT_SESSION_MINUTES must be at least 35 minutes',
      );
    }
  }

  async createCheckoutForBooking(
    bookingId: string,
    buyerId: string,
  ): Promise<CreateBookingCheckoutResult> {
    this.assertConfigured();

    const now = new Date();
    let booking = await paymentRepository.findCheckoutContext(bookingId, buyerId);
    if (!booking) throw ApiError.notFound('Booking not found');

    if (booking.status !== 'PENDING_PAYMENT') {
      throw ApiError.conflict('This booking is no longer awaiting payment');
    }

    if (booking.payments.length !== 1) {
      logger.error(
        { bookingId, paymentCount: booking.payments.length },
        'Booking must have exactly one initial payment attempt',
      );
      throw ApiError.internal('Booking payment record is inconsistent');
    }

    const payment = booking.payments[0]!;
    if (
      payment.status !== 'PENDING' ||
      payment.amount !== booking.totalAmount ||
      payment.currency !== booking.currency
    ) {
      throw ApiError.conflict('Booking payment is not available for Checkout');
    }

    const holdExpired = isBookingHoldExpired(booking.holdExpiresAt, now);
    const hasAmbiguousCheckoutCreation = Boolean(
      payment.checkoutCreationStartedAt &&
      !payment.stripeCheckoutSessionId &&
      !payment.stripeCheckoutSessionUrl,
    );
    const idempotencyRetryCutoff = payment.checkoutCreationStartedAt
      ? new Date(payment.checkoutCreationStartedAt.getTime() + IDEMPOTENCY_RETRY_WINDOW_MS)
      : null;
    const idempotencyRetryWindowElapsed = Boolean(
      hasAmbiguousCheckoutCreation && idempotencyRetryCutoff && now >= idempotencyRetryCutoff,
    );

    if (idempotencyRetryWindowElapsed) {
      if (holdExpired) {
        await stripeWebhookRepository.flagAmbiguousCheckoutForReview(payment.id, now);
      }
      throw ApiError.conflict(
        'Checkout creation outcome is still unknown. A new Stripe Session will not be created; payment review is required after the original hold expires',
      );
    }

    const recoveringAmbiguousCheckout =
      holdExpired && Boolean(hasAmbiguousCheckoutCreation && payment.checkoutExpiresAt);

    if (holdExpired && !recoveringAmbiguousCheckout) {
      await bookingRepository.expirePendingBooking(booking.id, now);
      throw ApiError.conflict('Booking hold expired. Create a new booking to continue');
    }

    let successUrl =
      payment.checkoutSuccessUrl ??
      `${env.FRONTEND_URL.replace(/\/$/, '')}/checkout/success` +
        `?bookingId=${encodeURIComponent(booking.id)}&session_id={CHECKOUT_SESSION_ID}`;
    let cancelUrl =
      payment.checkoutCancelUrl ??
      `${env.FRONTEND_URL.replace(/\/$/, '')}/checkout/cancel` +
        `?bookingId=${encodeURIComponent(booking.id)}`;

    if (payment.stripeCheckoutSessionId || payment.stripeCheckoutSessionUrl) {
      if (!payment.stripeCheckoutSessionId || !payment.stripeCheckoutSessionUrl) {
        logger.error(
          { bookingId, paymentId: payment.id },
          'Stripe Checkout Session persistence is incomplete',
        );
        throw ApiError.serviceUnavailable('Checkout session is being reconciled. Please retry');
      }

      this.assertSafeCheckoutUrl(payment.stripeCheckoutSessionUrl);
      return {
        checkoutUrl: payment.stripeCheckoutSessionUrl,
        checkoutExpiresAt: booking.holdExpiresAt!,
      };
    }

    const candidateExpiresAt = new Date(
      now.getTime() + env.STRIPE_CHECKOUT_SESSION_MINUTES * 60_000,
    );
    const maximumExpiry = now.getTime() + STRIPE_MAX_SESSION_MINUTES * 60_000;
    if (candidateExpiresAt.getTime() > maximumExpiry) {
      throw ApiError.serviceUnavailable('Configured Stripe Checkout expiry exceeds Stripe limits');
    }

    let checkoutClaim: Awaited<ReturnType<typeof paymentRepository.beginCheckoutSessionCreation>>;
    try {
      checkoutClaim = recoveringAmbiguousCheckout
        ? {
            expiresAt: payment.checkoutExpiresAt!,
            successUrl: payment.checkoutSuccessUrl ?? successUrl,
            cancelUrl: payment.checkoutCancelUrl ?? cancelUrl,
          }
        : await paymentRepository.beginCheckoutSessionCreation({
            bookingId: booking.id,
            buyerId,
            paymentId: payment.id,
            now,
            expiresAt: candidateExpiresAt,
            successUrl,
            cancelUrl,
          });
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.serviceUnavailable(
          'Checkout state changed concurrently. Retry with the same Idempotency-Key',
        );
      }
      throw error;
    }

    let expiresAt: Date;
    if (checkoutClaim) {
      expiresAt = checkoutClaim.expiresAt;
      successUrl = checkoutClaim.successUrl;
      cancelUrl = checkoutClaim.cancelUrl;
    } else {
      booking = await paymentRepository.findCheckoutContext(bookingId, buyerId);
      if (!booking || booking.status !== 'PENDING_PAYMENT') {
        throw ApiError.conflict('Booking is no longer available for Checkout');
      }
      if (isBookingHoldExpired(booking.holdExpiresAt, new Date())) {
        await bookingRepository.expirePendingBooking(booking.id);
        throw ApiError.conflict('Booking hold expired. Create a new booking to continue');
      }

      const refreshedPayment = booking.payments[0];
      if (refreshedPayment) {
        successUrl = refreshedPayment.checkoutSuccessUrl ?? successUrl;
        cancelUrl = refreshedPayment.checkoutCancelUrl ?? cancelUrl;
      }
      if (
        refreshedPayment &&
        (refreshedPayment.stripeCheckoutSessionId || refreshedPayment.stripeCheckoutSessionUrl)
      ) {
        if (
          !refreshedPayment.stripeCheckoutSessionId ||
          !refreshedPayment.stripeCheckoutSessionUrl
        ) {
          throw ApiError.serviceUnavailable('Checkout session is being reconciled. Please retry');
        }
        this.assertSafeCheckoutUrl(refreshedPayment.stripeCheckoutSessionUrl);
        return {
          checkoutUrl: refreshedPayment.stripeCheckoutSessionUrl,
          checkoutExpiresAt: booking.holdExpiresAt!,
        };
      }

      if (
        !refreshedPayment ||
        refreshedPayment.status !== 'PENDING' ||
        !refreshedPayment.checkoutCreationStartedAt ||
        !refreshedPayment.checkoutExpiresAt
      ) {
        throw ApiError.conflict('Booking is no longer available for Checkout');
      }

      expiresAt = refreshedPayment.checkoutExpiresAt;
    }

    const lineItems = booking.items.map((item) => ({
      // Only immutable booking snapshots belong in the Stripe idempotent request body.
      name: `${item.eventTitleSnapshot} — ${item.ticketNameSnapshot}`,
      unitAmount: item.unitPriceSnapshot,
      quantity: item.quantity,
    }));

    const calculatedTotal = lineItems.reduce(
      (sum, item) => sum + item.unitAmount * item.quantity,
      0,
    );

    if (
      !Number.isSafeInteger(calculatedTotal) ||
      calculatedTotal !== booking.totalAmount ||
      booking.items.some(
        (item) =>
          !Number.isSafeInteger(item.unitPriceSnapshot) ||
          item.unitPriceSnapshot < 0 ||
          item.lineTotal !== item.unitPriceSnapshot * item.quantity,
      )
    ) {
      logger.error(
        { bookingId, calculatedTotal, bookingTotal: booking.totalAmount },
        'Booking snapshot amount invariant failed before Stripe Checkout',
      );
      throw ApiError.internal('Booking amount snapshot is inconsistent');
    }

    let session: Stripe.Checkout.Session;
    try {
      session = await stripeGateway.createCheckoutSession(
        {
          bookingId: booking.id,
          paymentId: payment.id,
          customerEmail: booking.buyer.email,
          currency: booking.currency,
          lineItems,
          successUrl,
          cancelUrl,
          expiresAt,
        },
        `booking-checkout-${payment.id}`,
      );
    } catch (error) {
      const definitiveFailure =
        !recoveringAmbiguousCheckout && stripeGateway.isDefinitiveRequestError(error);

      if (definitiveFailure) {
        try {
          await bookingRepository.failPendingBookingCheckout(booking.id, buyerId);
        } catch (compensationError) {
          logger.error(
            { err: compensationError, bookingId, paymentId: payment.id },
            'Failed to release booking after definitive Stripe Checkout failure',
          );
        }
      }

      logger.error(
        {
          err: error,
          bookingId,
          paymentId: payment.id,
          retrySafe: !definitiveFailure,
          ambiguousRecovery: recoveringAmbiguousCheckout,
        },
        'Stripe Checkout Session creation failed',
      );
      throw ApiError.serviceUnavailable(
        definitiveFailure
          ? 'Stripe Checkout could not be started. The ticket reservation was released'
          : 'Stripe Checkout is temporarily unavailable. Retry this request with the same Idempotency-Key',
      );
    }

    if (session.status !== 'open') {
      await stripeWebhookRepository.reconcileCheckoutSession(session);
      throw ApiError.conflict(
        'Stripe Checkout Session is already complete or expired; booking status is being reconciled',
      );
    }

    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : (session.payment_intent?.id ?? null);

    const sessionExpiry = new Date(session.expires_at * 1000);
    const expectedExpirySeconds = Math.floor(expiresAt.getTime() / 1000);

    if (
      !session.url ||
      session.mode !== 'payment' ||
      session.status !== 'open' ||
      session.livemode !== (env.STRIPE_MODE === 'live') ||
      session.client_reference_id !== booking.id ||
      session.metadata?.bookingId !== booking.id ||
      session.metadata?.paymentId !== payment.id ||
      session.amount_total !== booking.totalAmount ||
      session.currency !== booking.currency ||
      session.expires_at !== expectedExpirySeconds
    ) {
      logger.error(
        {
          bookingId,
          paymentId: payment.id,
          stripeSessionId: session.id,
          sessionMode: session.mode,
          sessionStatus: session.status,
          sessionAmount: session.amount_total,
          sessionCurrency: session.currency,
          sessionExpiry: session.expires_at,
        },
        'Stripe Checkout Session did not match the expected booking snapshot',
      );
      throw ApiError.serviceUnavailable('Stripe Checkout response could not be verified');
    }

    this.assertSafeCheckoutUrl(session.url);

    try {
      await paymentRepository.persistCheckoutSession({
        bookingId: booking.id,
        paymentId: payment.id,
        sessionId: session.id,
        sessionUrl: session.url,
        paymentIntentId,
        expiresAt: sessionExpiry,
      });
    } catch (error) {
      logger.error(
        { err: error, bookingId, paymentId: payment.id, stripeSessionId: session.id },
        'Stripe Checkout Session was created but could not be persisted',
      );
      throw ApiError.serviceUnavailable(
        'Checkout is being reconciled. Retry with the same Idempotency-Key',
      );
    }

    return {
      checkoutUrl: session.url,
      checkoutExpiresAt: sessionExpiry,
    };
  }

  async cancelCheckoutForBooking(bookingId: string, buyerId: string) {
    const now = new Date();
    const booking = await paymentRepository.findCheckoutContext(bookingId, buyerId);
    if (!booking) throw ApiError.notFound('Booking not found');

    if (booking.status !== 'PENDING_PAYMENT') {
      throw ApiError.conflict('Only a pending payment booking can be cancelled');
    }

    if (isBookingHoldExpired(booking.holdExpiresAt, now)) {
      await bookingRepository.expirePendingBooking(booking.id, now);
      throw ApiError.conflict('Booking hold has already expired');
    }

    const payment = booking.payments[0];
    if (booking.payments.length !== 1 || !payment || payment.status !== 'PENDING') {
      throw ApiError.conflict('Booking payment is not cancellable');
    }

    if (!payment.stripeCheckoutSessionId && payment.stripeCheckoutSessionUrl) {
      logger.error(
        { bookingId, paymentId: payment.id },
        'Checkout URL exists without its Stripe Session ID',
      );
      throw ApiError.serviceUnavailable('Checkout session is being reconciled');
    }

    if (
      !payment.stripeCheckoutSessionId &&
      !payment.stripeCheckoutSessionUrl &&
      payment.checkoutCreationStartedAt
    ) {
      throw ApiError.serviceUnavailable(
        'Checkout Session creation is in progress. Retry cancellation shortly',
      );
    }

    if (payment.stripeCheckoutSessionId) {
      let session: Stripe.Checkout.Session;
      try {
        session = await stripeGateway.expireCheckoutSession(payment.stripeCheckoutSessionId);
      } catch (expireError) {
        try {
          session = await stripeGateway.retrieveCheckoutSession(payment.stripeCheckoutSessionId);
        } catch (retrieveError) {
          logger.error(
            {
              err: retrieveError,
              expireError,
              bookingId,
              paymentId: payment.id,
              stripeSessionId: payment.stripeCheckoutSessionId,
            },
            'Unable to determine Stripe Checkout Session state during cancellation',
          );
          throw ApiError.serviceUnavailable(
            'Unable to safely cancel Checkout right now. Please retry',
          );
        }
      }

      if (session.status === 'complete') {
        throw ApiError.conflict('Payment is already being processed; booking cannot be cancelled');
      }

      if (session.status !== 'expired') {
        throw ApiError.serviceUnavailable(
          'Stripe Checkout could not be safely expired. Please retry',
        );
      }
    }

    let result: Awaited<ReturnType<typeof bookingRepository.cancelPendingBooking>>;
    try {
      result = await bookingRepository.cancelPendingBooking(bookingId, buyerId);
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.serviceUnavailable(
          'Booking changed concurrently. Please retry cancellation',
        );
      }
      throw error;
    }
    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Booking not found');
    if (result.kind === 'NOT_PENDING') {
      throw ApiError.conflict('Booking is no longer awaiting payment');
    }
    if (result.kind === 'CHECKOUT_IN_PROGRESS') {
      throw ApiError.serviceUnavailable(
        'Checkout Session creation is in progress. Retry cancellation shortly',
      );
    }
    if (result.kind === 'NOT_DUE') {
      throw ApiError.conflict('Booking cancellation could not be completed');
    }

    return result.booking;
  }

  private assertSafeCheckoutUrl(value: string): void {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw ApiError.serviceUnavailable('Stripe returned an invalid Checkout URL');
    }

    if (parsed.protocol !== 'https:' || parsed.hostname !== 'checkout.stripe.com') {
      logger.error(
        { hostname: parsed.hostname, protocol: parsed.protocol },
        'Stripe returned an unexpected Checkout URL host',
      );
      throw ApiError.serviceUnavailable('Stripe returned an unexpected Checkout URL');
    }
  }
}

export const paymentService = new PaymentService();
