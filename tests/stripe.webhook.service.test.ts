import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';

const gatewayMocks = vi.hoisted(() => ({
  constructWebhookEvent: vi.fn(),
}));

const repositoryMocks = vi.hoisted(() => ({
  processEvent: vi.fn(),
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.gateway.js', () => ({
  stripeGateway: gatewayMocks,
}));

vi.mock('../src/modules/payment/gateways/stripe/stripe.webhook.repository.js', () => ({
  stripeWebhookRepository: repositoryMocks,
}));

import { stripeWebhookService } from '../src/modules/payment/gateways/stripe/stripe.webhook.service.js';

const payload = Buffer.from('{"id":"evt_test_123"}');
const signature = 't=123,v1=test-signature';
const event = {
  id: 'evt_test_123',
  type: 'checkout.session.completed',
  livemode: false,
} as Stripe.Event;

describe('StripeWebhookService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    gatewayMocks.constructWebhookEvent.mockReturnValue(event);
    repositoryMocks.processEvent.mockResolvedValue({
      duplicate: false,
      outcome: 'PAYMENT_CONFIRMED',
    });
  });

  it('verifies the raw payload through the Stripe gateway before processing the event', async () => {
    const result = await stripeWebhookService.handle(payload, signature);

    expect(gatewayMocks.constructWebhookEvent).toHaveBeenCalledWith(payload, signature);
    expect(repositoryMocks.processEvent).toHaveBeenCalledWith(event);
    expect(result).toEqual({
      duplicate: false,
      outcome: 'PAYMENT_CONFIRMED',
    });
  });

  it('does not process an event when Stripe signature verification fails', async () => {
    gatewayMocks.constructWebhookEvent.mockImplementation(() => {
      throw new Error('Invalid Stripe signature');
    });

    await expect(stripeWebhookService.handle(payload, signature)).rejects.toThrow(
      'Invalid Stripe signature',
    );
    expect(repositoryMocks.processEvent).not.toHaveBeenCalled();
  });

  it('returns duplicate deliveries without applying payment mutations again', async () => {
    repositoryMocks.processEvent.mockResolvedValue({
      duplicate: true,
      outcome: 'DUPLICATE',
    });

    const result = await stripeWebhookService.handle(payload, signature);

    expect(result).toEqual({ duplicate: true, outcome: 'DUPLICATE' });
    expect(repositoryMocks.processEvent).toHaveBeenCalledTimes(1);
  });

  it('propagates repository failures so Stripe receives a retryable server error', async () => {
    repositoryMocks.processEvent.mockRejectedValue(new Error('Database unavailable'));

    await expect(stripeWebhookService.handle(payload, signature)).rejects.toThrow(
      'Database unavailable',
    );
  });
});
