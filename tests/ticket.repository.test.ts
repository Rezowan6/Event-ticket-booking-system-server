import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  $transaction: vi.fn(),
  eventFindFirst: vi.fn(),
  ticketFindFirst: vi.fn(),
  ticketUpdateMany: vi.fn(),
  ticketFindUniqueOrThrow: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: { $transaction: prismaMocks.$transaction },
}));

import { ticketRepository } from '../src/modules/ticket/ticket.repository.js';

const input = {
  eventId: 'event-id',
  organizerId: 'organizer-id',
  ticketCode: 'a'.repeat(64),
  now: new Date('2026-12-23T12:00:00.000Z'),
};

const event = {
  id: input.eventId,
  title: 'Test Event',
  status: 'PUBLISHED',
  startsAt: new Date('2026-12-23T10:00:00.000Z'),
  endsAt: new Date('2026-12-23T14:00:00.000Z'),
};

const ticket = {
  id: 'ticket-id',
  status: 'ACTIVE',
  bookingItem: {
    ticketNameSnapshot: 'General Admission',
    booking: {
      id: 'booking-id',
      bookingCode: 'BOOKING123',
      status: 'CONFIRMED',
      payments: [{ id: 'payment-id' }],
    },
  },
};

const checkedIn = {
  id: 'ticket-id',
  status: 'USED',
  checkedInAt: input.now,
  event: {
    id: input.eventId,
    title: 'Test Event',
    startsAt: event.startsAt,
    endsAt: event.endsAt,
  },
  owner: { id: 'attendee-id', name: 'Attendee', email: 'attendee@example.com' },
  bookingItem: {
    ticketNameSnapshot: 'General Admission',
    booking: { bookingCode: 'BOOKING123' },
  },
};

describe('TicketRepository.checkIn', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.eventFindFirst.mockResolvedValue(event);
    prismaMocks.ticketFindFirst.mockResolvedValue(ticket);
    prismaMocks.ticketUpdateMany.mockResolvedValue({ count: 1 });
    prismaMocks.ticketFindUniqueOrThrow.mockResolvedValue(checkedIn);
    prismaMocks.auditCreate.mockResolvedValue({});
    prismaMocks.$transaction.mockImplementation(async (callback) =>
      callback({
        event: { findFirst: prismaMocks.eventFindFirst },
        issuedTicket: {
          findFirst: prismaMocks.ticketFindFirst,
          updateMany: prismaMocks.ticketUpdateMany,
          findUniqueOrThrow: prismaMocks.ticketFindUniqueOrThrow,
        },
        auditLog: { create: prismaMocks.auditCreate },
      }),
    );
  });

  it('atomically marks an eligible paid ticket as USED and writes an audit record', async () => {
    const result = await ticketRepository.checkIn(input);

    expect(result).toEqual({ kind: 'CHECKED_IN', ticket: checkedIn });
    expect(prismaMocks.ticketUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'ticket-id',
          eventId: input.eventId,
          status: 'ACTIVE',
          bookingItem: {
            is: {
              booking: {
                is: {
                  status: 'CONFIRMED',
                  payments: { some: { status: 'SUCCEEDED' } },
                },
              },
            },
          },
        }),
        data: {
          status: 'USED',
          checkedInAt: input.now,
          checkedInBy: input.organizerId,
        },
      }),
    );
    expect(prismaMocks.auditCreate).toHaveBeenCalledTimes(1);
  });

  it('does not write check-in when another request already consumed the ticket', async () => {
    prismaMocks.ticketUpdateMany.mockResolvedValue({ count: 0 });

    const result = await ticketRepository.checkIn(input);

    expect(result).toEqual({ kind: 'ALREADY_CHECKED_IN' });
    expect(prismaMocks.auditCreate).not.toHaveBeenCalled();
  });

  it('rejects scans outside the event time window before looking up a ticket', async () => {
    prismaMocks.eventFindFirst.mockResolvedValue({
      ...event,
      startsAt: new Date('2026-12-23T13:00:00.000Z'),
    });

    const result = await ticketRepository.checkIn(input);

    expect(result).toEqual({ kind: 'EVENT_NOT_OPEN' });
    expect(prismaMocks.ticketFindFirst).not.toHaveBeenCalled();
    expect(prismaMocks.ticketUpdateMany).not.toHaveBeenCalled();
  });

  it(
    'does not consume tickets when booking is not confirmed or payment is not successful',
    async () => {
      prismaMocks.ticketFindFirst.mockResolvedValue({
        ...ticket,
        bookingItem: {
          ...ticket.bookingItem,
          booking: { ...ticket.bookingItem.booking, payments: [] },
        },
      });

      const result = await ticketRepository.checkIn(input);

      expect(result).toEqual({ kind: 'PAYMENT_NOT_SUCCEEDED' });
      expect(prismaMocks.ticketUpdateMany).not.toHaveBeenCalled();
    },
  );
});
