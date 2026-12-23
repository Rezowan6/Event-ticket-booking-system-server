import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  userFindUnique: vi.fn(),
  bookingFindUnique: vi.fn(),
  bookingCreate: vi.fn(),
  ticketTypeFindMany: vi.fn(),
  ticketTypeUpdateMany: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    $transaction: prismaMocks.transaction,
  },
}));
vi.mock('../src/utils/prisma.util.js', () => ({
  isPrismaError: vi.fn().mockReturnValue(false),
}));

import { bookingRepository } from '../src/modules/booking/booking.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');
const holdExpiresAt = new Date('2026-12-23T12:30:00.000Z');

describe('BookingRepository immutable event snapshot', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.userFindUnique.mockResolvedValue({
      id: 'buyer-id',
      role: 'ATTENDEE',
      status: 'ACTIVE',
    });
    prismaMocks.bookingFindUnique.mockResolvedValue(null);
    prismaMocks.ticketTypeFindMany.mockResolvedValue([
      {
        id: 'ticket-type-id',
        eventId: 'event-id',
        name: 'General Admission',
        priceAmount: 2500,
        currency: 'usd',
        availableQuantity: 5,
        isActive: true,
        salesStartAt: null,
        salesEndAt: null,
        event: {
          id: 'event-id',
          status: 'PUBLISHED',
          startsAt: new Date('2027-01-01T10:00:00.000Z'),
          title: 'Sample Event',
        },
      },
    ]);
    prismaMocks.ticketTypeUpdateMany.mockResolvedValue({ count: 1 });
    prismaMocks.bookingCreate.mockResolvedValue({ id: 'booking-id' });
    prismaMocks.auditCreate.mockResolvedValue({});
    prismaMocks.transaction.mockImplementation((callback) =>
      callback({
        user: { findUnique: prismaMocks.userFindUnique },
        booking: {
          findUnique: prismaMocks.bookingFindUnique,
          create: prismaMocks.bookingCreate,
        },
        ticketType: {
          findMany: prismaMocks.ticketTypeFindMany,
          updateMany: prismaMocks.ticketTypeUpdateMany,
        },
        auditLog: { create: prismaMocks.auditCreate },
      }),
    );
  });

  it('persists the event title snapshot together with ticket name and price', async () => {
    const result = await bookingRepository.createHold({
      buyerId: 'buyer-id',
      idempotencyKey: 'booking-idempotency-key',
      requestHash: 'request-hash',
      bookingCode: 'BOOK-123',
      holdExpiresAt,
      now,
      items: [{ ticketTypeId: 'ticket-type-id', quantity: 2 }],
    });

    expect(result).toMatchObject({ kind: 'CREATED' });
    expect(prismaMocks.bookingCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: {
            create: [
              {
                ticketTypeId: 'ticket-type-id',
                ticketNameSnapshot: 'General Admission',
                eventTitleSnapshot: 'Sample Event',
                unitPriceSnapshot: 2500,
                quantity: 2,
                lineTotal: 5000,
              },
            ],
          },
        }),
      }),
    );
  });
});
