import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type { AdminBookingListQuery } from './booking.admin.validation.js';

const adminBookingSelect = {
  id: true,
  bookingCode: true,
  status: true,
  totalAmount: true,
  currency: true,
  holdExpiresAt: true,
  paymentReviewReason: true,
  paymentReviewAt: true,
  createdAt: true,
  updatedAt: true,
  buyer: { select: { id: true, name: true, email: true } },
  items: {
    orderBy: [{ id: 'asc' }],
    select: {
      id: true,
      ticketNameSnapshot: true,
      eventTitleSnapshot: true,
      unitPriceSnapshot: true,
      quantity: true,
      lineTotal: true,
      ticketType: {
        select: {
          event: { select: { id: true, title: true, startsAt: true, status: true } },
        },
      },
    },
  },
  payments: {
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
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

export class BookingAdminRepository {
  async listBookings(query: AdminBookingListQuery) {
    const where: Prisma.BookingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { bookingCode: { contains: query.search, mode: 'insensitive' } },
              { buyer: { is: { name: { contains: query.search, mode: 'insensitive' } } } },
              { buyer: { is: { email: { contains: query.search, mode: 'insensitive' } } } },
              { items: { some: { eventTitleSnapshot: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.BookingOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };
    const [data, totalItems] = await prisma.$transaction(
      [
        prisma.booking.findMany({
          where,
          select: adminBookingSelect,
          orderBy: [orderBy, { id: 'asc' }],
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
}

export const bookingAdminRepository = new BookingAdminRepository();
