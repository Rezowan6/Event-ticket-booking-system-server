import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import type { CreateTicketTypeInput, UpdateTicketTypeInput } from './ticketType.interface.js';

const ticketTypeSelect = {
  id: true,
  eventId: true,
  name: true,
  description: true,
  priceAmount: true,
  currency: true,
  totalQuantity: true,
  availableQuantity: true,
  reservedQuantity: true,
  soldQuantity: true,
  salesStartAt: true,
  salesEndAt: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TicketTypeSelect;

export type TicketTypeRecord = Prisma.TicketTypeGetPayload<{
  select: typeof ticketTypeSelect;
}>;

export type TicketTypeDeleteResult =
  | { kind: 'NOT_FOUND' }
  | { kind: 'DELETED' }
  | { kind: 'DEACTIVATED'; ticketType: TicketTypeRecord };

export class TicketTypeRepository {
  async listPublicByEvent(eventId: string) {
    const event = await prisma.event.findFirst({
      where: { id: eventId, status: 'PUBLISHED' },
      select: { id: true },
    });
    if (!event) return null;

    const now = new Date();
    return prisma.ticketType.findMany({
      where: {
        eventId,
        isActive: true,
        event: { status: 'PUBLISHED' },
        OR: [{ salesStartAt: null }, { salesStartAt: { lte: now } }],
        AND: [{ OR: [{ salesEndAt: null }, { salesEndAt: { gt: now } }] }],
      },
      select: ticketTypeSelect,
      orderBy: [{ priceAmount: 'asc' }, { id: 'asc' }],
    });
  }

  async listOrganizerByEvent(eventId: string, organizerId: string) {
    const event = await prisma.event.findFirst({
      where: { id: eventId, organizerId },
      select: { id: true },
    });
    if (!event) return null;

    const ticketTypes = await prisma.ticketType.findMany({
      where: { eventId },
      select: ticketTypeSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return ticketTypes;
  }

  async create(eventId: string, organizerId: string, input: CreateTicketTypeInput) {
    return prisma.$transaction(
      async (tx) => {
        const event = await tx.event.findFirst({
          where: { id: eventId, organizerId },
          select: { id: true, status: true, startsAt: true, endsAt: true },
        });
        if (!event || event.status === 'CANCELLED' || event.status === 'COMPLETED') {
          return null;
        }

        const salesStartAt = input.salesStartAt ?? null;
        const salesEndAt = input.salesEndAt ?? null;
        if (
          (salesStartAt && salesStartAt >= event.startsAt) ||
          (salesEndAt && (salesEndAt > event.startsAt || salesEndAt <= new Date())) ||
          (salesStartAt && salesEndAt && salesEndAt <= salesStartAt)
        ) {
          return { kind: 'INVALID_SALES_WINDOW' as const };
        }

        const existingCurrency = await tx.ticketType.findFirst({
          where: { eventId, currency: { not: input.currency } },
          select: { id: true },
        });
        if (existingCurrency) {
          return { kind: 'CURRENCY_MISMATCH' as const };
        }

        const ticketType = await tx.ticketType.create({
          data: {
            eventId,
            name: input.name,
            description: input.description,
            priceAmount: input.priceAmount,
            currency: input.currency,
            totalQuantity: input.totalQuantity,
            availableQuantity: input.totalQuantity,
            reservedQuantity: 0,
            soldQuantity: 0,
            salesStartAt,
            salesEndAt,
          },
          select: ticketTypeSelect,
        });

        await tx.auditLog.create({
          data: {
            actorId: organizerId,
            action: 'TICKET_TYPE_CREATED',
            entityType: 'TICKET_TYPE',
            entityId: ticketType.id,
            metadata: { eventId, totalQuantity: input.totalQuantity, currency: input.currency },
          },
        });
        return { kind: 'CREATED' as const, ticketType };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async update(ticketTypeId: string, organizerId: string, input: UpdateTicketTypeInput) {
    return prisma.$transaction(
      async (tx) => {
        const current = await tx.ticketType.findFirst({
          where: { id: ticketTypeId, event: { organizerId } },
          select: {
            ...ticketTypeSelect,
            event: { select: { status: true, startsAt: true } },
          },
        });
        if (!current) return { kind: 'NOT_FOUND' as const };
        if (current.event.status === 'CANCELLED' || current.event.status === 'COMPLETED') {
          return { kind: 'INVALID_EVENT_STATE' as const };
        }

        const nextTotal = input.totalQuantity ?? current.totalQuantity;
        const committed = current.reservedQuantity + current.soldQuantity;
        if (nextTotal < committed) return { kind: 'QUANTITY_BELOW_COMMITTED' as const };

        const nextSalesStart =
          input.salesStartAt === undefined ? current.salesStartAt : input.salesStartAt;
        const nextSalesEnd = input.salesEndAt === undefined ? current.salesEndAt : input.salesEndAt;
        if (
          (nextSalesStart && nextSalesStart >= current.event.startsAt) ||
          (nextSalesEnd && nextSalesEnd > current.event.startsAt) ||
          (nextSalesStart && nextSalesEnd && nextSalesEnd <= nextSalesStart)
        ) {
          return { kind: 'INVALID_SALES_WINDOW' as const };
        }

        if (input.currency !== undefined) {
          const otherCurrency = await tx.ticketType.findFirst({
            where: {
              eventId: current.eventId,
              id: { not: ticketTypeId },
              currency: { not: input.currency },
            },
            select: { id: true },
          });
          if (otherCurrency) {
            return { kind: 'CURRENCY_MISMATCH' as const };
          }
        }

        const data: Prisma.TicketTypeUpdateInput = {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.priceAmount !== undefined ? { priceAmount: input.priceAmount } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.totalQuantity !== undefined
            ? { totalQuantity: nextTotal, availableQuantity: nextTotal - committed }
            : {}),
          ...(input.salesStartAt !== undefined ? { salesStartAt: input.salesStartAt } : {}),
          ...(input.salesEndAt !== undefined ? { salesEndAt: input.salesEndAt } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        };

        const changed = await tx.ticketType.updateMany({
          where: { id: ticketTypeId, event: { organizerId } },
          data,
        });
        if (changed.count !== 1) return { kind: 'NOT_FOUND' as const };

        const ticketType = await tx.ticketType.findUniqueOrThrow({
          where: { id: ticketTypeId },
          select: ticketTypeSelect,
        });

        await tx.auditLog.create({
          data: {
            actorId: organizerId,
            action: 'TICKET_TYPE_UPDATED',
            entityType: 'TICKET_TYPE',
            entityId: ticketTypeId,
            metadata: {
              changedFields: Object.keys(input),
              previousTotalQuantity: current.totalQuantity,
              newTotalQuantity: ticketType.totalQuantity,
            },
          },
        });
        return { kind: 'UPDATED' as const, ticketType };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async delete(ticketTypeId: string, organizerId: string): Promise<TicketTypeDeleteResult> {
    return prisma.$transaction(
      async (tx) => {
        const current = await tx.ticketType.findFirst({
          where: { id: ticketTypeId, event: { organizerId } },
          select: {
            ...ticketTypeSelect,
            event: { select: { status: true } },
          },
        });
        if (!current) return { kind: 'NOT_FOUND' };
        if (current.event.status === 'CANCELLED' || current.event.status === 'COMPLETED') {
          return { kind: 'NOT_FOUND' };
        }

        const bookingItemCount = await tx.bookingItem.count({ where: { ticketTypeId } });
        if (bookingItemCount > 0 || current.reservedQuantity > 0 || current.soldQuantity > 0) {
          const ticketType = await tx.ticketType.update({
            where: { id: ticketTypeId },
            data: { isActive: false },
            select: ticketTypeSelect,
          });
          await tx.auditLog.create({
            data: {
              actorId: organizerId,
              action: 'TICKET_TYPE_DEACTIVATED',
              entityType: 'TICKET_TYPE',
              entityId: ticketTypeId,
              metadata: { eventId: current.eventId, bookingItemCount },
            },
          });
          return { kind: 'DEACTIVATED', ticketType };
        }

        await tx.ticketType.delete({ where: { id: ticketTypeId } });
        await tx.auditLog.create({
          data: {
            actorId: organizerId,
            action: 'TICKET_TYPE_DELETED',
            entityType: 'TICKET_TYPE',
            entityId: ticketTypeId,
            metadata: { eventId: current.eventId },
          },
        });
        return { kind: 'DELETED' };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}

export const ticketTypeRepository = new TicketTypeRepository();
