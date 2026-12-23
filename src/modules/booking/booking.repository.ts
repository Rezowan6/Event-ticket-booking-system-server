import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type {
  BookingListQuery,
  BookingManagementListQuery,
  CreateBookingRepositoryInput,
} from './booking.interface.js';

const bookingSelect = {
  id: true,
  bookingCode: true,
  status: true,
  totalAmount: true,
  currency: true,
  holdExpiresAt: true,
  createdAt: true,
  updatedAt: true,
  items: {
    orderBy: [{ ticketTypeId: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      ticketTypeId: true,
      ticketNameSnapshot: true,
      eventTitleSnapshot: true,
      unitPriceSnapshot: true,
      quantity: true,
      lineTotal: true,
      ticketType: {
        select: {
          event: {
            select: {
              id: true,
              title: true,
              slug: true,
              city: true,
              venue: true,
              startsAt: true,
            },
          },
        },
      },
    },
  },
  payments: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      provider: true,
      status: true,
      amount: true,
      currency: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.BookingSelect;

export type BookingRecord = Prisma.BookingGetPayload<{
  select: typeof bookingSelect;
}>;

const bookingManagementSelect = {
  ...bookingSelect,
  buyer: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} satisfies Prisma.BookingSelect;

export type BookingManagementRecord = Prisma.BookingGetPayload<{
  select: typeof bookingManagementSelect;
}>;

function createBookingManagementWhere(
  query: BookingManagementListQuery,
  eventId?: string,
): Prisma.BookingWhereInput {
  const andConditions: Prisma.BookingWhereInput[] = [];

  if (query.search) {
    andConditions.push({
      OR: [
        { bookingCode: { contains: query.search, mode: 'insensitive' } },
        { buyer: { is: { name: { contains: query.search, mode: 'insensitive' } } } },
        { buyer: { is: { email: { contains: query.search, mode: 'insensitive' } } } },
        {
          items: { some: { eventTitleSnapshot: { contains: query.search, mode: 'insensitive' } } },
        },
      ],
    });
  }

  if (eventId) {
    andConditions.push({
      items: {
        some: {
          ticketType: {
            is: { eventId },
          },
        },
      },
    });
  }

  return {
    ...(query.status ? { status: query.status } : {}),
    ...(query.paymentStatus ? { payments: { some: { status: query.paymentStatus } } } : {}),
    ...(query.currency ? { currency: query.currency } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  };
}

function createBookingManagementOrderBy(
  query: BookingManagementListQuery,
): Prisma.BookingOrderByWithRelationInput[] {
  const primary: Prisma.BookingOrderByWithRelationInput =
    query.sortBy === 'createdAt'
      ? { createdAt: query.sortOrder }
      : query.sortBy === 'updatedAt'
        ? { updatedAt: query.sortOrder }
        : query.sortBy === 'totalAmount'
          ? { totalAmount: query.sortOrder }
          : { bookingCode: query.sortOrder };

  return [primary, { id: 'asc' }];
}

export type CreateBookingRepositoryResult =
  | { kind: 'CREATED'; booking: BookingRecord }
  | { kind: 'REPLAYED'; booking: BookingRecord }
  | { kind: 'BUYER_NOT_FOUND' }
  | { kind: 'BUYER_NOT_ACTIVE' }
  | { kind: 'NOT_ATTENDEE' }
  | { kind: 'IDEMPOTENCY_CONFLICT' }
  | { kind: 'TICKET_TYPE_NOT_FOUND' }
  | { kind: 'EVENT_UNAVAILABLE' }
  | { kind: 'TICKET_TYPE_UNAVAILABLE' }
  | { kind: 'INSUFFICIENT_INVENTORY' }
  | { kind: 'INVALID_PRICE_TOTAL' };

export type ReleaseBookingResult =
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_PENDING' }
  | { kind: 'NOT_DUE' }
  | { kind: 'CHECKOUT_IN_PROGRESS' }
  | { kind: 'UPDATED'; booking: BookingRecord };

class BookingTransactionAbort extends Error {
  constructor(readonly result: 'INSUFFICIENT_INVENTORY') {
    super(result);
  }
}

export class BookingRepository {
  private async runSerializable<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 10_000,
        });
      } catch (error) {
        if (isPrismaError(error, 'P2034') && attempt === 0) {
          continue;
        }
        throw error;
      }
    }

    throw new Error('Serializable transaction retry exhausted');
  }

  private async findByIdempotencyKey(buyerId: string, idempotencyKey: string) {
    return prisma.booking.findUnique({
      where: {
        buyerId_idempotencyKey: {
          buyerId,
          idempotencyKey,
        },
      },
      select: {
        ...bookingSelect,
        idempotencyRequestHash: true,
      },
    });
  }

  async createHold(input: CreateBookingRepositoryInput): Promise<CreateBookingRepositoryResult> {
    try {
      return await this.runSerializable<CreateBookingRepositoryResult>(async (tx) => {
        const buyer = await tx.user.findUnique({
          where: { id: input.buyerId },
          select: { id: true, role: true, status: true },
        });

        if (!buyer) return { kind: 'BUYER_NOT_FOUND' };
        if (buyer.status !== 'ACTIVE') return { kind: 'BUYER_NOT_ACTIVE' };
        if (buyer.role !== 'ATTENDEE') return { kind: 'NOT_ATTENDEE' };

        const existing = await tx.booking.findUnique({
          where: {
            buyerId_idempotencyKey: {
              buyerId: input.buyerId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: {
            ...bookingSelect,
            idempotencyRequestHash: true,
          },
        });

        if (existing) {
          if (existing.idempotencyRequestHash !== input.requestHash) {
            return { kind: 'IDEMPOTENCY_CONFLICT' };
          }
          return { kind: 'REPLAYED', booking: existing };
        }

        const orderedItems = [...input.items].sort((a, b) =>
          a.ticketTypeId.localeCompare(b.ticketTypeId),
        );
        const ticketTypes = await tx.ticketType.findMany({
          where: { id: { in: orderedItems.map((item) => item.ticketTypeId) } },
          select: {
            id: true,
            eventId: true,
            name: true,
            priceAmount: true,
            currency: true,
            availableQuantity: true,
            isActive: true,
            salesStartAt: true,
            salesEndAt: true,
            event: {
              select: {
                id: true,
                status: true,
                startsAt: true,
                title: true,
              },
            },
          },
        });

        if (ticketTypes.length !== orderedItems.length) {
          return { kind: 'TICKET_TYPE_NOT_FOUND' };
        }

        const ticketTypeById = new Map(
          ticketTypes.map((ticketType) => [ticketType.id, ticketType]),
        );
        const firstTicketType = ticketTypeById.get(orderedItems[0]!.ticketTypeId);
        if (!firstTicketType) return { kind: 'TICKET_TYPE_NOT_FOUND' };

        const eventId = firstTicketType.eventId;
        const currency = firstTicketType.currency;

        if (
          firstTicketType.event.status !== 'PUBLISHED' ||
          firstTicketType.event.startsAt <= input.now
        ) {
          return { kind: 'EVENT_UNAVAILABLE' };
        }

        let totalAmount = 0;
        const bookingItems: Array<{
          ticketTypeId: string;
          ticketNameSnapshot: string;
          eventTitleSnapshot: string;
          unitPriceSnapshot: number;
          quantity: number;
          lineTotal: number;
        }> = [];

        for (const item of orderedItems) {
          const ticketType = ticketTypeById.get(item.ticketTypeId);
          if (!ticketType) return { kind: 'TICKET_TYPE_NOT_FOUND' };
          if (ticketType.eventId !== eventId || ticketType.currency !== currency) {
            return { kind: 'TICKET_TYPE_UNAVAILABLE' };
          }
          if (ticketType.event.status !== 'PUBLISHED' || ticketType.event.startsAt <= input.now) {
            return { kind: 'EVENT_UNAVAILABLE' };
          }
          if (
            !ticketType.isActive ||
            (ticketType.salesStartAt !== null && ticketType.salesStartAt > input.now) ||
            (ticketType.salesEndAt !== null && ticketType.salesEndAt <= input.now)
          ) {
            return { kind: 'TICKET_TYPE_UNAVAILABLE' };
          }
          if (ticketType.availableQuantity < item.quantity) {
            return { kind: 'INSUFFICIENT_INVENTORY' };
          }

          const lineTotal = ticketType.priceAmount * item.quantity;
          if (
            !Number.isSafeInteger(lineTotal) ||
            lineTotal > 2_147_483_647 ||
            totalAmount + lineTotal > 2_147_483_647
          ) {
            return { kind: 'INVALID_PRICE_TOTAL' };
          }

          totalAmount += lineTotal;
          bookingItems.push({
            ticketTypeId: ticketType.id,
            ticketNameSnapshot: ticketType.name,
            eventTitleSnapshot: ticketType.event.title,
            unitPriceSnapshot: ticketType.priceAmount,
            quantity: item.quantity,
            lineTotal,
          });
        }

        // Stable ID order plus conditional updates prevents deadlocks and overselling.
        for (const item of bookingItems) {
          const ticketType = ticketTypeById.get(item.ticketTypeId)!;
          const reserved = await tx.ticketType.updateMany({
            where: {
              id: item.ticketTypeId,
              eventId,
              isActive: true,
              priceAmount: ticketType.priceAmount,
              currency,
              availableQuantity: { gte: item.quantity },
              event: {
                is: {
                  status: 'PUBLISHED',
                  startsAt: { gt: input.now },
                },
              },
              AND: [
                { OR: [{ salesStartAt: null }, { salesStartAt: { lte: input.now } }] },
                { OR: [{ salesEndAt: null }, { salesEndAt: { gt: input.now } }] },
              ],
            },
            data: {
              availableQuantity: { decrement: item.quantity },
              reservedQuantity: { increment: item.quantity },
            },
          });

          if (reserved.count !== 1) {
            // Throwing rolls back every earlier ticket-type update in this transaction.
            throw new BookingTransactionAbort('INSUFFICIENT_INVENTORY');
          }
        }

        const booking = await tx.booking.create({
          data: {
            bookingCode: input.bookingCode,
            buyerId: input.buyerId,
            status: 'PENDING_PAYMENT',
            totalAmount,
            currency,
            idempotencyKey: input.idempotencyKey,
            idempotencyRequestHash: input.requestHash,
            holdExpiresAt: input.holdExpiresAt,
            items: {
              create: bookingItems,
            },
            payments: {
              create: {
                provider: 'stripe',
                status: 'PENDING',
                amount: totalAmount,
                currency,
              },
            },
          },
          select: bookingSelect,
        });

        await tx.auditLog.create({
          data: {
            actorId: input.buyerId,
            action: 'BOOKING_CREATED',
            entityType: 'BOOKING',
            entityId: booking.id,
            metadata: {
              bookingCode: booking.bookingCode,
              itemCount: bookingItems.length,
              totalQuantity: bookingItems.reduce((sum, item) => sum + item.quantity, 0),
              totalAmount,
              currency,
              holdExpiresAt: input.holdExpiresAt.toISOString(),
            },
          },
        });

        return { kind: 'CREATED', booking };
      });
    } catch (error) {
      if (error instanceof BookingTransactionAbort) {
        return { kind: error.result };
      }

      if (isPrismaError(error, 'P2002')) {
        const existing = await this.findByIdempotencyKey(input.buyerId, input.idempotencyKey);
        if (existing) {
          if (existing.idempotencyRequestHash !== input.requestHash) {
            return { kind: 'IDEMPOTENCY_CONFLICT' };
          }
          return { kind: 'REPLAYED', booking: existing };
        }
      }

      throw error;
    }
  }

  async listAdminBookings(query: BookingManagementListQuery) {
    const where = createBookingManagementWhere(query);
    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.booking.findMany({
          where,
          select: bookingManagementSelect,
          orderBy: createBookingManagementOrderBy(query),
          skip: getPaginationOffset(query.page, query.pageSize),
          take: query.pageSize,
        }),
        prisma.booking.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  async listOrganizerEventBookings(
    eventId: string,
    organizerId: string,
    query: BookingManagementListQuery,
  ) {
    const ownedEvent = await prisma.event.findFirst({
      where: { id: eventId, organizerId },
      select: { id: true },
    });
    if (!ownedEvent) return null;

    const where = createBookingManagementWhere(query, eventId);
    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.booking.findMany({
          where,
          select: bookingManagementSelect,
          orderBy: createBookingManagementOrderBy(query),
          skip: getPaginationOffset(query.page, query.pageSize),
          take: query.pageSize,
        }),
        prisma.booking.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  async findMyBooking(bookingId: string, buyerId: string): Promise<BookingRecord | null> {
    return prisma.booking.findFirst({
      where: { id: bookingId, buyerId },
      select: bookingSelect,
    });
  }

  async listMyBookings(buyerId: string, query: BookingListQuery) {
    const where: Prisma.BookingWhereInput = { buyerId };
    const [data, totalItems] = await prisma.$transaction([
      prisma.booking.findMany({
        where,
        select: bookingSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: getPaginationOffset(query.page, query.pageSize),
        take: query.pageSize,
      }),
      prisma.booking.count({ where }),
    ]);

    return {
      data,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  private async releasePendingBooking(
    bookingId: string,
    buyerId: string | null,
    action: 'CANCELLED' | 'EXPIRED' | 'CHECKOUT_FAILED',
    now: Date,
  ): Promise<ReleaseBookingResult> {
    return this.runSerializable<ReleaseBookingResult>(async (tx) => {
      const current = await tx.booking.findFirst({
        where: {
          id: bookingId,
          ...(buyerId ? { buyerId } : {}),
        },
        select: {
          id: true,
          status: true,
          holdExpiresAt: true,
          items: {
            select: {
              ticketTypeId: true,
              quantity: true,
            },
          },
          payments: {
            select: {
              stripeCheckoutSessionId: true,
              checkoutCreationStartedAt: true,
            },
          },
        },
      });

      if (!current) return { kind: 'NOT_FOUND' };
      if (current.status !== 'PENDING_PAYMENT') return { kind: 'NOT_PENDING' };
      if (
        action === 'CANCELLED' &&
        current.payments.some(
          (payment) => payment.checkoutCreationStartedAt && !payment.stripeCheckoutSessionId,
        )
      ) {
        return { kind: 'CHECKOUT_IN_PROGRESS' };
      }

      if (
        action === 'EXPIRED' &&
        current.payments.some(
          (payment) => payment.stripeCheckoutSessionId || payment.checkoutCreationStartedAt,
        )
      ) {
        return { kind: 'CHECKOUT_IN_PROGRESS' };
      }

      const expired =
        current.holdExpiresAt === null || current.holdExpiresAt.getTime() <= now.getTime();

      if (action === 'EXPIRED' && !expired) return { kind: 'NOT_DUE' };

      const nextStatus = expired || action === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED';
      const changed = await tx.booking.updateMany({
        where: {
          id: bookingId,
          status: 'PENDING_PAYMENT',
          ...(expired
            ? { OR: [{ holdExpiresAt: null }, { holdExpiresAt: { lte: now } }] }
            : { holdExpiresAt: { gt: now } }),
        },
        data: { status: nextStatus },
      });

      if (changed.count !== 1) return { kind: 'NOT_PENDING' };

      for (const item of current.items) {
        const released = await tx.ticketType.updateMany({
          where: {
            id: item.ticketTypeId,
            reservedQuantity: { gte: item.quantity },
          },
          data: {
            reservedQuantity: { decrement: item.quantity },
            availableQuantity: { increment: item.quantity },
          },
        });

        if (released.count !== 1) {
          throw new Error('Booking inventory invariant violated during reservation release');
        }
      }

      await tx.payment.updateMany({
        where: {
          bookingId,
          status: 'PENDING',
        },
        data: {
          status: nextStatus === 'CANCELLED' ? 'FAILED' : 'EXPIRED',
          failureReason:
            nextStatus === 'EXPIRED'
              ? 'Booking hold expired'
              : action === 'CHECKOUT_FAILED'
                ? 'Stripe Checkout could not be started'
                : 'Booking cancelled by attendee',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: nextStatus === 'CANCELLED' && action === 'CANCELLED' ? buyerId : null,
          action:
            action === 'CHECKOUT_FAILED' && nextStatus === 'CANCELLED'
              ? 'BOOKING_CHECKOUT_FAILED'
              : nextStatus === 'CANCELLED'
                ? 'BOOKING_CANCELLED'
                : 'BOOKING_EXPIRED',
          entityType: 'BOOKING',
          entityId: bookingId,
          metadata: {
            previousStatus: 'PENDING_PAYMENT',
            newStatus: nextStatus,
            releasedItemCount: current.items.length,
          },
        },
      });

      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        select: bookingSelect,
      });

      return { kind: 'UPDATED', booking };
    });
  }

  cancelPendingBooking(bookingId: string, buyerId: string, now = new Date()) {
    return this.releasePendingBooking(bookingId, buyerId, 'CANCELLED', now);
  }

  expirePendingBooking(bookingId: string, now = new Date()) {
    return this.releasePendingBooking(bookingId, null, 'EXPIRED', now);
  }

  failPendingBookingCheckout(bookingId: string, buyerId: string, now = new Date()) {
    return this.releasePendingBooking(bookingId, buyerId, 'CHECKOUT_FAILED', now);
  }

  async expirePendingBookings(now = new Date(), batchSize = 100): Promise<number> {
    const dueBookings = await prisma.booking.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        OR: [{ holdExpiresAt: null }, { holdExpiresAt: { lte: now } }],
        payments: {
          none: {
            OR: [
              { stripeCheckoutSessionId: { not: null } },
              { checkoutCreationStartedAt: { not: null } },
            ],
          },
        },
      },
      select: { id: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: Math.min(Math.max(batchSize, 1), 500),
    });

    let expiredCount = 0;
    for (const booking of dueBookings) {
      const result = await this.expirePendingBooking(booking.id, now);
      if (result.kind === 'UPDATED' && result.booking.status === 'EXPIRED') {
        expiredCount += 1;
      }
    }

    return expiredCount;
  }
}

export const bookingRepository = new BookingRepository();
