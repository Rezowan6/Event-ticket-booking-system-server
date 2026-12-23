import { describe, expect, it } from 'vitest';
import {
  createBookingRequestHash,
  generateBookingCode,
  getBookingHoldExpiresAt,
  isBookingHoldExpired,
} from '../src/modules/booking/booking.policy.js';

describe('Booking policy - Phase 10', () => {
  it('creates the same request fingerprint regardless of item order', () => {
    const first = createBookingRequestHash([
      { ticketTypeId: 'ticket-b', quantity: 2 },
      { ticketTypeId: 'ticket-a', quantity: 1 },
    ]);
    const second = createBookingRequestHash([
      { ticketTypeId: 'ticket-a', quantity: 1 },
      { ticketTypeId: 'ticket-b', quantity: 2 },
    ]);

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it('generates a high-entropy booking code within the database length limit', () => {
    const code = generateBookingCode();

    expect(code).toMatch(/^[A-F0-9]{24}$/);
    expect(generateBookingCode()).not.toBe(code);
  });

  it('calculates hold expiry using minutes', () => {
    const now = new Date('2026-12-23T09:00:00.000Z');

    expect(getBookingHoldExpiresAt(now, 30).toISOString())
      .toBe('2026-12-23T09:30:00.000Z');
  });

  it('treats a null or elapsed hold expiry as expired', () => {
    const now = new Date('2026-12-23T09:30:00.000Z');

    expect(isBookingHoldExpired(null, now)).toBe(true);
    expect(isBookingHoldExpired(new Date('2026-12-23T09:29:59.999Z'), now)).toBe(true);
    expect(isBookingHoldExpired(new Date('2026-12-23T09:30:00.001Z'), now)).toBe(false);
  });
});
