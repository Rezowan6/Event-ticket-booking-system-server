import { describe, expect, it } from 'vitest';
import { adminEventListQuerySchema } from '../src/modules/event/event.admin.validation.js';
import { adminBookingListQuerySchema } from '../src/modules/booking/booking.admin.validation.js';
import { adminPaymentListQuerySchema } from '../src/modules/payment/payment.admin.validation.js';

describe('admin event list query', () => {
  it('applies bounded pagination and deterministic sort defaults', () => {
    expect(adminEventListQuerySchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 10,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('rejects unsupported category, sort field, and reversed date range', () => {
    expect(adminEventListQuerySchema.safeParse({ category: 'unlisted' }).success).toBe(false);
    expect(adminEventListQuerySchema.safeParse({ sortBy: 'organizerId' }).success).toBe(false);
    expect(
      adminEventListQuerySchema.safeParse({
        from: '2026-12-24T00:00:00.000Z',
        to: '2026-12-23T00:00:00.000Z',
      }).success,
    ).toBe(false);
  });
});

describe('admin booking list query', () => {
  it('normalizes currency and applies pagination defaults', () => {
    expect(adminBookingListQuerySchema.parse({ currency: 'USD' })).toMatchObject({
      currency: 'usd',
      page: 1,
      pageSize: 10,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('rejects invalid currency, unknown filters, and reversed date range', () => {
    expect(adminBookingListQuerySchema.safeParse({ currency: 'US' }).success).toBe(false);
    expect(adminBookingListQuerySchema.safeParse({ buyerId: 'any' }).success).toBe(false);
    expect(
      adminBookingListQuerySchema.safeParse({
        from: '2026-12-24T00:00:00.000Z',
        to: '2026-12-23T00:00:00.000Z',
      }).success,
    ).toBe(false);
  });
});

describe('admin payment list query', () => {
  it('accepts an inclusive minor-unit amount range', () => {
    expect(adminPaymentListQuerySchema.parse({ minAmount: '1000', maxAmount: '5000' })).toMatchObject({
      minAmount: 1000,
      maxAmount: 5000,
    });
  });

  it('rejects a reversed amount range', () => {
    expect(adminPaymentListQuerySchema.safeParse({ minAmount: 5000, maxAmount: 1000 }).success).toBe(false);
  });
});
