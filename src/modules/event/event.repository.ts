import { Prisma, type EventStatus } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type {
  AdminEventListQuery,
  CreateEventInput,
  OrganizerEventListQuery,
  PublicEventListQuery,
  UpdateEventInput,
} from './event.interface.js';

const eventSelect = {
  id: true,
  organizerId: true,
  title: true,
  slug: true,
  category: true,
  description: true,
  venue: true,
  city: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  status: true,
  imageUrl: true,
  createdAt: true,
  updatedAt: true,
  organizer: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.EventSelect;

const adminEventSelect = {
  ...eventSelect,
  _count: {
    select: { ticketTypes: true, issuedTickets: true },
  },
} satisfies Prisma.EventSelect;

const publicEventSelect = {
  id: true,
  title: true,
  slug: true,
  category: true,
  description: true,
  venue: true,
  city: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  imageUrl: true,
} satisfies Prisma.EventSelect;

export type EventRecord = Prisma.EventGetPayload<{
  select: typeof eventSelect;
}>;

export type PublicEventRecord = Prisma.EventGetPayload<{
  select: typeof publicEventSelect;
}>;

export type EventMutationResult =
  | { kind: 'NOT_FOUND' }
  | { kind: 'INVALID_STATE'; status: EventStatus }
  | { kind: 'HAS_HISTORY' }
  | { kind: 'HAS_ACTIVE_BOOKINGS' }
  | { kind: 'UPDATED'; event: EventRecord }
  | { kind: 'DELETED' };

export class EventRepository {
  async create(data: CreateEventInput & { organizerId: string; slug: string }) {
    return prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data,
        select: eventSelect,
      });

      await tx.auditLog.create({
        data: {
          actorId: data.organizerId,
          action: 'EVENT_CREATED',
          entityType: 'EVENT',
          entityId: event.id,
          metadata: {
            title: event.title,
            category: event.category,
            initialStatus: event.status,
          },
        },
      });

      return event;
    });
  }

  findPublicById(eventId: string) {
    return prisma.event.findFirst({
      where: {
        id: eventId,
        status: 'PUBLISHED',
      },
      select: eventSelect,
    });
  }

  findOrganizerById(eventId: string, organizerId: string) {
    return prisma.event.findFirst({
      where: {
        id: eventId,
        organizerId,
      },
      select: eventSelect,
    });
  }

  async listPublicEvents(query: PublicEventListQuery) {
    const now = new Date();
    const where: Prisma.EventWhereInput = {
      status: 'PUBLISHED',
      ...(query.category ? { category: query.category } : {}),
      ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { venue: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.availableOnly
        ? {
            ticketTypes: {
              some: {
                isActive: true,
                availableQuantity: { gt: 0 },
                AND: [
                  { OR: [{ salesStartAt: null }, { salesStartAt: { lte: now } }] },
                  { OR: [{ salesEndAt: null }, { salesEndAt: { gte: now } }] },
                ],
              },
            },
          }
        : {}),
    };

    const primaryOrder: Prisma.EventOrderByWithRelationInput =
      query.sortBy === 'startsAt'
        ? { startsAt: query.sortOrder }
        : query.sortBy === 'createdAt'
          ? { createdAt: query.sortOrder }
          : { title: query.sortOrder };
    const orderBy: Prisma.EventOrderByWithRelationInput[] = [primaryOrder, { id: 'asc' }];

    const skip = getPaginationOffset(query.page, query.pageSize);

    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.event.findMany({
          where,
          select: publicEventSelect,
          orderBy,
          skip,
          take: query.pageSize,
        }),
        prisma.event.count({ where }),
      ],
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  async listOrganizerEvents(organizerId: string, query: OrganizerEventListQuery) {
    const where: Prisma.EventWhereInput = {
      organizerId,
    };

    const skip = getPaginationOffset(query.page, query.pageSize);

    const [data, totalItems] = await prisma.$transaction([
      prisma.event.findMany({
        where,
        select: eventSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      prisma.event.count({ where }),
    ]);

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  async update(eventId: string, organizerId: string, data: UpdateEventInput) {
    return prisma.$transaction(async (tx) => {
      const event = await tx.event.update({
        where: {
          id: eventId,
          organizerId,
        },
        data,
        select: eventSelect,
      });

      await tx.auditLog.create({
        data: {
          actorId: organizerId,
          action: 'EVENT_UPDATED',
          entityType: 'EVENT',
          entityId: eventId,
          metadata: {
            changedFields: Object.keys(data),
          },
        },
      });

      return event;
    });
  }

  async publish(eventId: string, organizerId: string): Promise<EventMutationResult> {
    return prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: {
          id: eventId,
          organizerId,
        },
      });

      if (!event) {
        return { kind: 'NOT_FOUND' };
      }

      if (event.status !== 'DRAFT') {
        return {
          kind: 'INVALID_STATE',
          status: event.status,
        };
      }

      const now = new Date();

      if (event.startsAt <= now || event.endsAt <= event.startsAt) {
        return {
          kind: 'INVALID_STATE',
          status: event.status,
        };
      }

      const changed = await tx.event.updateMany({
        where: {
          id: eventId,
          organizerId,
          status: 'DRAFT',
        },
        data: {
          status: 'PUBLISHED',
        },
      });

      if (changed.count !== 1) {
        return {
          kind: 'INVALID_STATE',
          status: event.status,
        };
      }

      const updated = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: eventSelect,
      });

      await tx.auditLog.create({
        data: {
          actorId: organizerId,
          action: 'EVENT_PUBLISHED',
          entityType: 'EVENT',
          entityId: eventId,
          metadata: {
            previousStatus: 'DRAFT',
            newStatus: 'PUBLISHED',
          },
        },
      });

      return {
        kind: 'UPDATED',
        event: updated,
      };
    });
  }

  async cancel(eventId: string, organizerId: string): Promise<EventMutationResult> {
    return prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: {
          id: eventId,
          organizerId,
        },
      });

      if (!event) {
        return { kind: 'NOT_FOUND' };
      }

      if (event.status === 'CANCELLED') {
        return {
          kind: 'UPDATED',
          event: await tx.event.findUniqueOrThrow({
            where: { id: eventId },
            select: eventSelect,
          }),
        };
      }

      if (event.status === 'COMPLETED') {
        return {
          kind: 'INVALID_STATE',
          status: event.status,
        };
      }

      const activeBookingItems = await tx.bookingItem.count({
        where: {
          ticketType: {
            eventId,
          },
          booking: {
            status: {
              in: ['PENDING_PAYMENT', 'CONFIRMED', 'PAYMENT_REVIEW', 'REFUND_PENDING'],
            },
          },
        },
      });

      const issuedTicketCount = await tx.issuedTicket.count({
        where: { eventId },
      });

      if (activeBookingItems > 0 || issuedTicketCount > 0) {
        return { kind: 'HAS_ACTIVE_BOOKINGS' };
      }

      const updated = await tx.event.update({
        where: {
          id: eventId,
          organizerId,
        },
        data: {
          status: 'CANCELLED',
        },
        select: eventSelect,
      });

      await tx.auditLog.create({
        data: {
          actorId: organizerId,
          action: 'EVENT_CANCELLED',
          entityType: 'EVENT',
          entityId: eventId,
          metadata: {
            previousStatus: event.status,
            newStatus: 'CANCELLED',
          },
        },
      });

      return {
        kind: 'UPDATED',
        event: updated,
      };
    });
  }

  async deleteDraft(eventId: string, organizerId: string): Promise<EventMutationResult> {
    return prisma.$transaction(
      async (tx) => {
        const event = await tx.event.findFirst({
          where: {
            id: eventId,
            organizerId,
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!event) {
          return { kind: 'NOT_FOUND' };
        }

        if (event.status !== 'DRAFT') {
          return {
            kind: 'INVALID_STATE',
            status: event.status,
          };
        }

        const [issuedTicketCount, bookingItemCount] = await Promise.all([
          tx.issuedTicket.count({
            where: { eventId },
          }),

          tx.bookingItem.count({
            where: {
              ticketType: { eventId },
            },
          }),
        ]);

        if (issuedTicketCount > 0 || bookingItemCount > 0) {
          return { kind: 'HAS_HISTORY' };
        }

        // TicketType rows without booking history can be removed safely.
        await tx.ticketType.deleteMany({
          where: { eventId },
        });

        await tx.event.delete({
          where: {
            id: eventId,
            organizerId,
          },
        });

        return { kind: 'DELETED' };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      },
    );
  }
  async listAdminEvents(query: AdminEventListQuery) {
    const where: Prisma.EventWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.organizerId ? { organizerId: query.organizerId } : {}),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { slug: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { venue: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
              { organizer: { is: { name: { contains: query.search, mode: 'insensitive' } } } },
              { organizer: { is: { email: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.EventOrderByWithRelationInput =
      query.sortBy === 'createdAt'
        ? { createdAt: query.sortOrder }
        : query.sortBy === 'updatedAt'
          ? { updatedAt: query.sortOrder }
          : query.sortBy === 'startsAt'
            ? { startsAt: query.sortOrder }
            : query.sortBy === 'title'
              ? { title: query.sortOrder }
              : { status: query.sortOrder };

    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.event.findMany({
          where,
          select: adminEventSelect,
          orderBy: [orderBy, { id: 'asc' }],
          skip: getPaginationOffset(query.page, query.pageSize),
          take: query.pageSize,
        }),
        prisma.event.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }
}

export const eventRepository = new EventRepository();
