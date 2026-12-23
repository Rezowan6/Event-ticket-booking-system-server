import { logger } from '../../../../utils/logger.js';
import { stripeGateway } from './stripe.gateway.js';
import { stripeWebhookRepository } from './stripe.webhook.repository.js';

export class StripeWebhookService {
  async handle(payload: Buffer, signature: string) {
    const event = stripeGateway.constructWebhookEvent(payload, signature);
    const result = await stripeWebhookRepository.processEvent(event);

    if (
      result.outcome === 'PAYLOAD_MISMATCH' ||
      result.outcome === 'MODE_MISMATCH' ||
      result.outcome === 'PAYMENT_NOT_FOUND'
    ) {
      logger.error(
        {
          stripeEventId: event.id,
          eventType: event.type,
          outcome: result.outcome,
        },
        'Stripe webhook was verified but could not be matched to a local payment',
      );
    } else if (result.duplicate) {
      logger.info(
        { stripeEventId: event.id, eventType: event.type },
        'Duplicate Stripe webhook delivery ignored',
      );
    } else {
      logger.info(
        {
          stripeEventId: event.id,
          eventType: event.type,
          outcome: result.outcome,
        },
        'Stripe webhook processed',
      );
    }

    return result;
  }
}

export const stripeWebhookService = new StripeWebhookService();
