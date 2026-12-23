import type { Request, Response } from 'express';
import { ApiError } from '../../../../utils/ApiError.js';
import { stripeWebhookService } from './stripe.webhook.service.js';

export class StripeWebhookController {
  receive = async (req: Request, res: Response): Promise<void> => {
    if (!Buffer.isBuffer(req.body)) {
      throw ApiError.badRequest('Stripe webhook requires an unparsed JSON request body');
    }

    const signature = req.get('stripe-signature');
    if (!signature) {
      throw ApiError.badRequest('Missing Stripe-Signature header');
    }

    await stripeWebhookService.handle(req.body, signature);

    res.status(200).json({ received: true });
  };
}

export const stripeWebhookController = new StripeWebhookController();
