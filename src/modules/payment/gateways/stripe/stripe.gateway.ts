import Stripe from 'stripe';
import { env } from '../../../../configs/env.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { getStripeClient } from './stripe.client.js';

export interface StripeCheckoutLineItem {
  name: string;
  unitAmount: number;
  quantity: number;
}

export interface CreateStripeCheckoutInput {
  bookingId: string;
  paymentId: string;
  customerEmail: string;
  currency: string;
  lineItems: StripeCheckoutLineItem[];
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
}

export class StripeGateway {
  async createCheckoutSession(
    input: CreateStripeCheckoutInput,
    idempotencyKey: string,
  ): Promise<Stripe.Checkout.Session> {
    const stripe = getStripeClient();

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.lineItems.map(
      (item) => ({
        quantity: item.quantity,
        price_data: {
          currency: input.currency,
          unit_amount: item.unitAmount,
          product_data: {
            name: item.name.slice(0, 250),
          },
        },
      }),
    );

    return stripe.checkout.sessions.create(
      {
        mode: 'payment',
        client_reference_id: input.bookingId,
        customer_email: input.customerEmail,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
        line_items: lineItems,
        metadata: {
          bookingId: input.bookingId,
          paymentId: input.paymentId,
        },
        payment_intent_data: {
          metadata: {
            bookingId: input.bookingId,
            paymentId: input.paymentId,
          },
        },
      },
      {
        idempotencyKey,
        maxNetworkRetries: 2,
      },
    );
  }

  constructWebhookEvent(payload: Buffer, signature: string): Stripe.Event {
    if (!env.STRIPE_WEBHOOK_SECRET.trim()) {
      throw ApiError.serviceUnavailable('Stripe webhook is not configured');
    }

    const stripe = getStripeClient();

    try {
      return stripe.webhooks.constructEvent(payload, signature, env.STRIPE_WEBHOOK_SECRET);
    } catch {
      throw ApiError.badRequest('Invalid Stripe webhook signature or payload');
    }
  }

  createFullRefund(
    paymentIntentId: string,
    metadata: Record<string, string>,
    idempotencyKey: string,
  ): Promise<Stripe.Refund> {
    return getStripeClient().refunds.create(
      {
        payment_intent: paymentIntentId,
        metadata,
      },
      {
        idempotencyKey,
        maxNetworkRetries: 2,
      },
    );
  }

  expireCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    return getStripeClient().checkout.sessions.expire(sessionId);
  }

  retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    return getStripeClient().checkout.sessions.retrieve(sessionId);
  }

  isDefinitiveRequestError(error: unknown): boolean {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code.toLowerCase()
        : '';

    // Stripe rejects reusing an idempotency key with changed parameters.
    // That does not prove the original Checkout Session was never created.
    if (message.includes('idempotency') || code.includes('idempotency')) {
      return false;
    }

    return (
      error instanceof Stripe.errors.StripeInvalidRequestError ||
      error instanceof Stripe.errors.StripeAuthenticationError ||
      error instanceof Stripe.errors.StripePermissionError
    );
  }
}

export const stripeGateway = new StripeGateway();
