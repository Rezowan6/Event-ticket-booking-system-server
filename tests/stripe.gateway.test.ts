import { describe, expect, it } from 'vitest';
import { stripeGateway } from '../src/modules/payment/gateways/stripe/stripe.gateway.js';

describe('StripeGateway error classification', () => {
  it('does not treat an idempotency conflict as proof that Checkout was not created', () => {
    expect(
      stripeGateway.isDefinitiveRequestError(
        new Error('Keys for idempotent requests can only be used with the same parameters'),
      ),
    ).toBe(false);
  });

  it('does not classify ambiguous network failures as definitive', () => {
    expect(stripeGateway.isDefinitiveRequestError(new Error('socket timeout'))).toBe(false);
  });
});
