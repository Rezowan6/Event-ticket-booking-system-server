import { createHash, randomBytes } from 'node:crypto';
import type { CreateBookingItemInput } from './booking.interface.js';

export function createBookingRequestHash(items: CreateBookingItemInput[]): string {
  const canonicalItems = [...items]
    .sort((left, right) => left.ticketTypeId.localeCompare(right.ticketTypeId))
    .map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity }));

  return createHash('sha256').update(JSON.stringify(canonicalItems)).digest('hex');
}

export function generateBookingCode(): string {
  return randomBytes(12).toString('hex').toUpperCase();
}

export function getBookingHoldExpiresAt(now: Date, holdMinutes: number): Date {
  return new Date(now.getTime() + holdMinutes * 60_000);
}

export function isBookingHoldExpired(holdExpiresAt: Date | null, now: Date): boolean {
  return holdExpiresAt === null || holdExpiresAt.getTime() <= now.getTime();
}
