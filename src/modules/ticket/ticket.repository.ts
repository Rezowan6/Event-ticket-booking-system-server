import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type {
  CheckInRepositoryInput,
  CheckInRepositoryResult,
  TicketListQuery,
} from './ticket.interface.js';

const attendeeTicketSelect = {
  id: true,
  ticketCode: true,
  status: true,
  checkedInAt: true,
  createdAt: true,
  event: {
    select: {
      id: true,
      title: true,
      slug: true,
      venue: true,
      city: true,
      startsAt: true,
      endsAt: true,
      timezone: true,
      status: true,
    },
  },
  bookingItem: {
    select: {
      id: true,
      ticketNameSnapshot: true,
      booking: {
        select: {
          id: true,
          bookingCode: true,
          status: true,
          totalAmount: true,
          currency: true,
          payments: {
            where: { status: 'SUCCEEDED' },
            where: { status: 'SUCCEEDED' },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
            select: { status: true },
          },
        },
      },
    },
  },
} satisfies Prisma.IssuedTicketSelect;

const organizerTicketSelect = {
  id: true,
  status: true,
  checkedInAt: true,
  createdAt: true,
  event: { select: { id: true, title: true, startsAt: true, endsAt: true } },
  owner: { select: { id: true, name: true, email: true } },
  bookingItem: {
    select: {
      ticketNameSnapshot: true,
      booking: {
        select: {
          id: true,
          bookingCode: true,
          status: true,
          payments: {
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
            select: { status: true },
          },
        },
      },
    },
  },
} satisfies Prisma.IssuedTicketSelect;

const checkedInTicketSelect = {
  id: true,
  status: true,
  checkedInAt: true,
  event: { select: { id: true, title: true, startsAt: true, endsAt: true } },
  owner: { select: { id: true, name: true, email: true } },
  bookingItem: {
    select: {
      ticketNameSnapshot: true,
      booking: { select: { bookingCode: true } },
    },
  },
} satisfies Prisma.IssuedTicketSelect;

export class TicketRepository {
  async listMine(ownerId: string, query: TicketListQuery) {
    const where: Prisma.IssuedTicketWhereInput = {
      ownerId,
      ...(query.status ? { status: query.status } : {}),
    };
    const skip = getPaginationOffset(query.page, query.pageSize);

    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.issuedTicket.findMany({
          where,
          select: attendeeTicketSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take: query.pageSize,
        }),
        prisma.issuedTicket.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { data, meta: createPaginationMeta(query.page, query.pageSize, totalItems) };
  }

  findMine(ticketId: string, ownerId: string) {
    return prisma.issuedTicket.findFirst({
      where: { id: ticketId, ownerId },
      select: attendeeTicketSelect,
    });
  }

  async listForEvent(
    eventId: string,
    organizerId: string | null,
    query: TicketListQuery,
  ) {
    const event = await prisma.event.findFirst({
      where: {
        id: eventId,
        ...(organizerId ? { organizerId } : {}),
      },
      select: { id: true },
    });
    if (!event) return null;

    const where: Prisma.IssuedTicketWhereInput = {
      eventId,
      ...(query.status ? { status: query.status } : {}),
    };
    const skip = getPaginationOffset(query.page, query.pageSize);

    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.issuedTicket.findMany({
          where,
          select: organizerTicketSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take: query.pageSize,
        }),
        prisma.issuedTicket.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { data, meta: createPaginationMeta(query.page, query.pageSize, totalItems) };
  }

  async checkIn(input: CheckInRepositoryInput): Promise<CheckInRepositoryResult> {
    return prisma.$transaction(
      async (tx) => {
        const event = await tx.event.findFirst({
          where: { id: input.eventId, organizerId: input.organizerId },
          select: { id: true, title: true, status: true, startsAt: true, endsAt: true },
        });
        if (!event) return { kind: 'EVENT_NOT_FOUND' };
        if (
          event.status !== 'PUBLISHED' ||
          input.now < event.startsAt ||
          input.now > event.endsAt
        ) {
          return { kind: 'EVENT_NOT_OPEN' };
        }

        const ticket = await tx.issuedTicket.findFirst({
          where: { eventId: input.eventId, ticketCode: input.ticketCode },
          select: {
            id: true,
            status: true,
            bookingItem: {
              select: {
                ticketNameSnapshot: true,
                booking: {
                  select: {
                    id: true,
                    bookingCode: true,
                    status: true,
                    payments: {
                      where: { status: 'SUCCEEDED' },
                      select: { id: true },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        });

        if (!ticket) return { kind: 'TICKET_NOT_FOUND' };
        if (ticket.status === 'USED') return { kind: 'ALREADY_CHECKED_IN' };
        if (ticket.status !== 'ACTIVE') return { kind: 'TICKET_NOT_ACTIVE' };
        if (ticket.bookingItem.booking.status !== 'CONFIRMED') {
          return { kind: 'BOOKING_NOT_CONFIRMED' };
        }
        if (ticket.bookingItem.booking.payments.length === 0) {
          return { kind: 'PAYMENT_NOT_SUCCEEDED' };
        }

        const changed = await tx.issuedTicket.updateMany({
          where: {
            id: ticket.id,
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
          },
          data: {
            status: 'USED',
            checkedInAt: input.now,
            checkedInBy: input.organizerId,
          },
        });
        if (changed.count !== 1) return { kind: 'ALREADY_CHECKED_IN' };

        const checkedInTicket = await tx.issuedTicket.findUniqueOrThrow({
          where: { id: ticket.id },
          select: checkedInTicketSelect,
        });

        await tx.auditLog.create({
          data: {
            actorId: input.organizerId,
            action: 'TICKET_CHECKED_IN',
            entityType: 'ISSUED_TICKET',
            entityId: ticket.id,
            metadata: {
              eventId: input.eventId,
              bookingId: ticket.bookingItem.booking.id,
              bookingCode: ticket.bookingItem.booking.bookingCode,
            },
          },
        });

        return { kind: 'CHECKED_IN', ticket: checkedInTicket };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      },
    );
  }
}

export const ticketRepository = new TicketRepository();
