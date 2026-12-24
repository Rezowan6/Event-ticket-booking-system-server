import { describe, expect, it } from 'vitest';
import {
  adminPaymentListQuerySchema,
  adminRefundBodySchema,
} from '../src/modules/payment/payment.admin.validation.js';

describe('Admin payment validation', () => {
  it('accepts bounded pagination and supported payment filters', () => {
    const result = adminPaymentListQuerySchema.safeParse({
      page: '2',
      pageSize: '25',
      status: 'SUCCEEDED',
      currency: 'USD',
      search: 'booking-123',
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        page: 2,
        pageSize: 25,
        status: 'SUCCEEDED',
        currency: 'usd',
      });
    }
  });

  it('rejects reversed date ranges and oversized pages', () => {
    expect(
      adminPaymentListQuerySchema.safeParse({
        from: '2026-02-01T00:00:00.000Z',
        to: '2026-01-01T00:00:00.000Z',
      }).success,
    ).toBe(false);

    expect(adminPaymentListQuerySchema.safeParse({ pageSize: 51 }).success).toBe(false);
  });

  it('requires a meaningful refund reason', () => {
    expect(adminRefundBodySchema.safeParse({ reason: 'short' }).success).toBe(false);
    expect(
      adminRefundBodySchema.safeParse({
        reason: 'Payment was captured after the booking hold expired',
      }).success,
    ).toBe(true);
  });
  it('accepts bounded minor-unit amount filters', () => {
    const result = adminPaymentListQuerySchema.safeParse({ minAmount: '500', maxAmount: '25000' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ minAmount: 500, maxAmount: 25000 });
  });

  it('rejects negative, fractional, oversized and reversed amount filters', () => {
    for (const query of [
      { minAmount: -1 },
      { maxAmount: 1.5 },
      { minAmount: 2_147_483_648 },
      { minAmount: 1000, maxAmount: 999 },
    ]) {
      expect(adminPaymentListQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
