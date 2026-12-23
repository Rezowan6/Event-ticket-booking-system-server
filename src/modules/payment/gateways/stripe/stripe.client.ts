import Stripe from 'stripe';
import { env } from '../../../../configs/env.js';
import { ApiError } from '../../../../utils/ApiError.js';

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe {
  const secretKey = env.STRIPE_SECRET_KEY.trim();

  if (!secretKey) {
    throw ApiError.serviceUnavailable('Stripe Checkout is not configured');
  }

  const expectedPrefix = env.STRIPE_MODE === 'test' ? 'sk_test_' : 'sk_live_';
  if (!secretKey.startsWith(expectedPrefix)) {
    throw ApiError.serviceUnavailable(
      `Stripe secret key does not match configured ${env.STRIPE_MODE} mode`,
    );
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey, {
      timeout: 10_000,
      maxNetworkRetries: 2,
    });
  }

  return stripeClient;
}

export function resetStripeClientForTests(): void {
  stripeClient = null;
}
