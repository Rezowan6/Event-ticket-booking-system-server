import Stripe from 'stripe';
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

  expireCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    return getStripeClient().checkout.sessions.expire(sessionId);
  }

  retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    return getStripeClient().checkout.sessions.retrieve(sessionId);
  }

  isDefinitiveRequestError(error: unknown): boolean {
    return (
      error instanceof Stripe.errors.StripeInvalidRequestError ||
      error instanceof Stripe.errors.StripeAuthenticationError ||
      error instanceof Stripe.errors.StripePermissionError
    );
  }
}

export const stripeGateway = new StripeGateway();
