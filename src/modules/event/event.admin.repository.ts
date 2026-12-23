import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type { AdminEventListQuery } from './event.admin.validation.js';

const adminEventSelect = {
  id: true,
  title: true,
  slug: true,
  category: true,
  venue: true,
  city: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  status: true,
  imageUrl: true,
  createdAt: true,
  updatedAt: true,
  organizer: { select: { id: true, name: true, email: true } },
  ticketTypes: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      currency: true,
      priceAmount: true,
      totalQuantity: true,
      availableQuantity: true,
      reservedQuantity: true,
      soldQuantity: true,
      isActive: true,
    },
  },
  _count: { select: { issuedTickets: true } },
} satisfies Prisma.EventSelect;

export class EventAdminRepository {
  async listEvents(query: AdminEventListQuery) {
    const where: Prisma.EventWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
              { venue: { contains: query.search, mode: 'insensitive' } },
              { organizer: { is: { name: { contains: query.search, mode: 'insensitive' } } } },
              { organizer: { is: { email: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.EventOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };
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

export const eventAdminRepository = new EventAdminRepository();
