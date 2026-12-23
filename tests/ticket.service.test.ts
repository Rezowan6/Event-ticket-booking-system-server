import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listMine: vi.fn(),
  findMine: vi.fn(),
  listForEvent: vi.fn(),
  checkIn: vi.fn(),
}));

vi.mock('../src/modules/ticket/ticket.repository.js', () => ({
  ticketRepository: repositoryMocks,
}));

import { ticketService } from '../src/modules/ticket/ticket.service.js';

const paidActiveTicket = {
  id: 'ticket-id',
  ticketCode: 'a'.repeat(64),
  status: 'ACTIVE',
  bookingItem: {
    booking: {
      status: 'CONFIRMED',
      payments: [{ status: 'SUCCEEDED' }],
    },
  },
};

describe('TicketService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it(
    'returns only the attendee ticket list and exposes QR payload for active paid tickets',
    async () => {
      repositoryMocks.listMine.mockResolvedValue({
        data: [paidActiveTicket],
        meta: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
      });

      const result = await ticketService.listMyTickets('attendee-id', {
        page: 1,
        pageSize: 10,
      });

      expect(repositoryMocks.listMine).toHaveBeenCalledWith('attendee-id', {
        page: 1,
        pageSize: 10,
      });
      expect(result.data[0]).toMatchObject({
        id: 'ticket-id',
        qrPayload: 'a'.repeat(64),
      });
      expect(result.data[0]).not.toHaveProperty('ticketCode');
    },
  );

  it('does not expose QR payload for cancelled, unpaid, or unconfirmed tickets', async () => {
    repositoryMocks.listMine.mockResolvedValue({
      data: [
        { ...paidActiveTicket, status: 'CANCELLED' },
        {
          ...paidActiveTicket,
          bookingItem: { booking: { status: 'PENDING_PAYMENT', payments: [] } },
        },
      ],
      meta: { page: 1, pageSize: 10, totalItems: 2, totalPages: 1 },
    });

    const result = await ticketService.listMyTickets('attendee-id', {
      page: 1,
      pageSize: 10,
    });

    expect(result.data.every((ticket) => ticket.qrPayload === null)).toBe(true);
  });

  it(
    'returns a private ticket detail with QR payload only when the booking is paid and active',
    async () => {
      repositoryMocks.findMine.mockResolvedValue(paidActiveTicket);

      const result = await ticketService.getMyTicket('ticket-id', 'attendee-id');

      expect(repositoryMocks.findMine).toHaveBeenCalledWith('ticket-id', 'attendee-id');
      expect(result.qrPayload).toBe('a'.repeat(64));
      expect(result).not.toHaveProperty('ticketCode');
    },
  );

  it('does not disclose another attendee ticket', async () => {
    repositoryMocks.findMine.mockResolvedValue(null);

    await expect(ticketService.getMyTicket('ticket-id', 'other-attendee')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('scopes organizer ticket listing to the authenticated organizer', async () => {
    repositoryMocks.listForEvent.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });

    await ticketService.listEventTickets('event-id', 'organizer-id', 'ORGANIZER', {
      page: 1,
      pageSize: 10,
    });

    expect(repositoryMocks.listForEvent).toHaveBeenCalledWith('event-id', 'organizer-id', {
      page: 1,
      pageSize: 10,
    });
  });

  it('allows admin event ticket listing without organizer scoping', async () => {
    repositoryMocks.listForEvent.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });

    await ticketService.listEventTickets('event-id', 'admin-id', 'ADMIN', {
      page: 1,
      pageSize: 10,
    });

    expect(repositoryMocks.listForEvent).toHaveBeenCalledWith('event-id', null, {
      page: 1,
      pageSize: 10,
    });
  });

  it('maps duplicate check-in attempts to a conflict', async () => {
    repositoryMocks.checkIn.mockResolvedValue({ kind: 'ALREADY_CHECKED_IN' });

    await expect(
      ticketService.checkInTicket('event-id', 'organizer-id', 'a'.repeat(64)),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('returns the checked-in ticket after repository transaction succeeds', async () => {
    const ticket = { id: 'ticket-id', status: 'USED' };
    repositoryMocks.checkIn.mockResolvedValue({ kind: 'CHECKED_IN', ticket });

    const result = await ticketService.checkInTicket(
      'event-id',
      'organizer-id',
      'a'.repeat(64),
    );

    expect(result).toBe(ticket);
    expect(repositoryMocks.checkIn).toHaveBeenCalledWith({
      eventId: 'event-id',
      organizerId: 'organizer-id',
      ticketCode: 'a'.repeat(64),
      now: expect.any(Date),
    });
  });
});
