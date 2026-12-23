import { describe, expect, it } from 'vitest';
import {
  createTicketTypeBodySchema,
  updateTicketTypeBodySchema,
} from '../src/modules/ticketType/ticketType.validation.js';

describe('TicketType validation - Phase 8', () => {
  const valid = {
    name: 'General Admission',
    description: 'Standard event entry',
    priceAmount: 2500,
    currency: 'USD',
    totalQuantity: 100,
    salesStartAt: '2027-01-01T00:00:00Z',
    salesEndAt: '2027-01-09T23:59:00Z',
  };

  it('accepts valid ticket type and normalizes currency', () => {
    const result = createTicketTypeBodySchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.currency).toBe('usd');
  });

  it('rejects client-controlled inventory fields', () => {
    expect(
      createTicketTypeBodySchema.safeParse({
        ...valid,
        availableQuantity: 100,
        reservedQuantity: 0,
        soldQuantity: 0,
      }).success,
    ).toBe(false);
  });

  it('rejects negative price and quantity', () => {
    expect(createTicketTypeBodySchema.safeParse({ ...valid, priceAmount: -1 }).success).toBe(false);
    expect(createTicketTypeBodySchema.safeParse({ ...valid, totalQuantity: 0 }).success).toBe(
      false,
    );
  });

  it('rejects malformed currency', () => {
    expect(createTicketTypeBodySchema.safeParse({ ...valid, currency: 'US' }).success).toBe(false);
  });

  it('rejects invalid sales range', () => {
    expect(
      createTicketTypeBodySchema.safeParse({
        ...valid,
        salesEndAt: '2027-01-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('rejects empty updates and accepts partial updates', () => {
    expect(updateTicketTypeBodySchema.safeParse({}).success).toBe(false);
    expect(updateTicketTypeBodySchema.safeParse({ priceAmount: 3000 }).success).toBe(true);
  });

  it('rejects manual inventory counter updates', () => {
    expect(updateTicketTypeBodySchema.safeParse({ availableQuantity: 500 }).success).toBe(false);
  });
});
