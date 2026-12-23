import { env } from '../../../../configs/env.js';
import { logger } from '../../../../utils/logger.js';
import { getExponentialBackoffMs } from '../../../../utils/backoff.util.js';
import { IDEMPOTENCY_RETRY_WINDOW_MS } from '../../../../utils/idempotency.util.js';
import { paymentService } from '../../payment.service.js';
import { paymentRepository } from '../../payment.repository.js';
import { stripeGateway } from './stripe.gateway.js';
import { stripeWebhookRepository } from './stripe.webhook.repository.js';

const MAX_STRIPE_RECONCILIATION_BATCH_SIZE = 2;

export class StripeReconciliationService {
  async reconcileDuePayments(now = new Date(), batchSize = env.JOB_BATCH_SIZE) {
    const staleBefore = new Date(
      now.getTime() - env.JOB_STALE_LOCK_MINUTES * 60_000,
    );
    const candidates = await paymentRepository.listStripeReconciliationCandidates(
      now,
      staleBefore,
      Math.min(batchSize, MAX_STRIPE_RECONCILIATION_BATCH_SIZE),
    );

    let inspected = 0;
    let reconciled = 0;
    let failed = 0;

    for (const candidate of candidates) {
      try {
        if (!candidate.stripeCheckoutSessionId) {
          const idempotencyRetryCutoff = new Date(
            candidate.checkoutCreationStartedAt!.getTime() + IDEMPOTENCY_RETRY_WINDOW_MS,
          );

          if (now >= idempotencyRetryCutoff) {
            if (
              !candidate.booking.holdExpiresAt ||
              candidate.booking.holdExpiresAt <= now
            ) {
              const flagged = await stripeWebhookRepository.flagAmbiguousCheckoutForReview(
                candidate.id,
                now,
              );
              if (flagged) {
                reconciled += 1;
                inspected += 1;
              }
            } else {
              await paymentRepository.markStripeReconciliationFailed(
                candidate.id,
                candidate.booking.holdExpiresAt,
              );
              failed += 1;
              logger.warn(
                { paymentId: candidate.id, bookingId: candidate.bookingId },
                'Stripe idempotency retry window elapsed; waiting for the original booking hold to expire before payment review',
              );
            }
            continue;
          }

          await paymentService.createCheckoutForBooking(
            candidate.bookingId,
            candidate.booking.buyerId,
          );
          await paymentRepository.markStripeReconciled(
            candidate.id,
            now,
            new Date(now.getTime() + env.JOB_STALE_LOCK_MINUTES * 60_000),
          );
          reconciled += 1;
          inspected += 1;
          continue;
        }

        let session = await stripeGateway.retrieveCheckoutSession(
          candidate.stripeCheckoutSessionId,
        );

        if (
          session.status === 'open' &&
          (!candidate.booking.holdExpiresAt || candidate.booking.holdExpiresAt <= now)
        ) {
          try {
            session = await stripeGateway.expireCheckoutSession(session.id);
          } catch {
            // A concurrent payment may have completed the Session between retrieve and expire.
            session = await stripeGateway.retrieveCheckoutSession(session.id);
          }
        }

        if (session.status === 'complete' || session.status === 'expired') {
          const result = await stripeWebhookRepository.reconcileCheckoutSession(session, now);
          if (
            result.outcome === 'PAYMENT_CONFIRMED' ||
            result.outcome === 'PAYMENT_REVIEW' ||
            result.outcome === 'BOOKING_EXPIRED' ||
            result.outcome === 'DUPLICATE'
          ) {
            reconciled += 1;
          }
        }

        await paymentRepository.markStripeReconciled(
          candidate.id,
          now,
          new Date(now.getTime() + env.JOB_STALE_LOCK_MINUTES * 60_000),
        );
        inspected += 1;
      } catch (error) {
        failed += 1;
        const retryDelayMs = getExponentialBackoffMs(
          candidate.stripeReconciliationAttempts + 1,
          60_000,
          30 * 60_000,
        );
        await paymentRepository.markStripeReconciliationFailed(
          candidate.id,
          new Date(now.getTime() + retryDelayMs),
        );
        logger.error(
          {
            err: error,
            paymentId: candidate.id,
            bookingId: candidate.bookingId,
            stripeCheckoutSessionId: candidate.stripeCheckoutSessionId,
            retryDelayMs,
          },
          'Stripe Checkout reconciliation failed; exponential retry was scheduled',
        );
      }
    }

    return { inspected, reconciled, failed };
  }
}

export const stripeReconciliationService = new StripeReconciliationService();
