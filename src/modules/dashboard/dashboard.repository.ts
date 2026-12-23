import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';

export class DashboardRepository {
  async getAttendeeDashboard(userId: string, now: Date) {
    const bookingWhere: Prisma.BookingWhereInput = { buyerId: userId };
    const [totalBookings, bookingStatuses, upcomingTickets, paymentStatuses, recentBookings] =
      await prisma.$transaction([
        prisma.booking.count({ where: bookingWhere }),
        prisma.booking.groupBy({
          by: ['status'],
          where: bookingWhere,
          _count: { _all: true },
        }),
        prisma.issuedTicket.count({
          where: {
            ownerId: userId,
            status: 'ACTIVE',
            event: { startsAt: { gt: now }, status: 'PUBLISHED' },
            bookingItem: {
              is: {
                booking: {
                  is: { status: 'CONFIRMED', payments: { some: { status: 'SUCCEEDED' } } },
                },
              },
            },
          },
        }),
        prisma.payment.groupBy({
          by: ['status'],
          where: { booking: { is: { buyerId: userId } } },
          _count: { _all: true },
        }),
        prisma.booking.findMany({
          where: bookingWhere,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 5,
          select: {
            id: true,
            bookingCode: true,
            status: true,
            totalAmount: true,
            currency: true,
            createdAt: true,
            items: {
              orderBy: [{ id: 'asc' }],
              take: 3,
              select: {
                ticketNameSnapshot: true,
                quantity: true,
                ticketType: {
                  select: { event: { select: { title: true, startsAt: true } } },
                },
              },
            },
          },
        }),
      ]);

    return {
      role: 'ATTENDEE' as const,
      totalBookings,
      bookingStatuses: Object.fromEntries(
        bookingStatuses.map((item) => [item.status, item._count._all]),
      ),
      upcomingActiveTickets: upcomingTickets,
      paymentStatuses: Object.fromEntries(
        paymentStatuses.map((item) => [item.status, item._count._all]),
      ),
      recentBookings,
    };
  }

  async getOrganizerDashboard(organizerId: string, now: Date) {
    const eventWhere: Prisma.EventWhereInput = { organizerId };
    const bookingEventWhere: Prisma.BookingWhereInput = {
      items: { some: { ticketType: { is: { event: { is: { organizerId } } } } } },
    };
    const paymentEventWhere: Prisma.PaymentWhereInput = {
      status: 'SUCCEEDED',
      booking: { is: bookingEventWhere },
    };

    const [
      eventStatuses,
      soldTickets,
      pendingBookings,
      confirmedBookings,
      revenueByCurrency,
      upcomingEvents,
      recentBookings,
    ] =
      await prisma.$transaction([
        prisma.event.groupBy({
          by: ['status'],
          where: eventWhere,
          _count: { _all: true },
        }),
        prisma.ticketType.aggregate({
          where: { event: { is: { organizerId } } },
          _sum: { soldQuantity: true },
        }),
        prisma.booking.count({
          where: { ...bookingEventWhere, status: 'PENDING_PAYMENT' },
        }),
        prisma.booking.count({
          where: { ...bookingEventWhere, status: 'CONFIRMED' },
        }),
        prisma.payment.groupBy({
          by: ['currency'],
          where: paymentEventWhere,
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.event.findMany({
          where: { ...eventWhere, status: 'PUBLISHED', startsAt: { gt: now } },
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
          take: 5,
          select: { id: true, title: true, startsAt: true, city: true, venue: true },
        }),
        prisma.booking.findMany({
          where: bookingEventWhere,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 5,
          select: {
            id: true,
            bookingCode: true,
            status: true,
            totalAmount: true,
            currency: true,
            createdAt: true,
            buyer: { select: { id: true, name: true } },
            items: {
              take: 3,
              orderBy: [{ id: 'asc' }],
              select: {
                ticketNameSnapshot: true,
                quantity: true,
                ticketType: { select: { event: { select: { id: true, title: true } } } },
              },
            },
          },
        }),
      ]);

    return {
      role: 'ORGANIZER' as const,
      eventStatuses: Object.fromEntries(
        eventStatuses.map((item) => [item.status, item._count._all]),
      ),
      totalSoldTickets: soldTickets._sum.soldQuantity ?? 0,
      pendingPaymentBookings: pendingBookings,
      confirmedBookings,
      capturedRevenueByCurrency: revenueByCurrency.map((item) => ({
        currency: item.currency,
        grossCapturedAmount: item._sum.amount ?? 0,
        successfulPaymentCount: item._count._all,
      })),
      upcomingEvents,
      recentBookings,
    };
  }

  async getAdminDashboard() {
    const [
      totalUsers,
      activeUsers,
      blockedUsers,
      usersByRole,
      eventStatuses,
      bookingStatuses,
      paymentSummary,
      recentPayments,
      recentActions,
    ] =
      await prisma.$transaction([
        prisma.user.count(),
        prisma.user.count({ where: { status: 'ACTIVE' } }),
        prisma.user.count({ where: { status: 'BLOCKED' } }),
        prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
        prisma.event.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.payment.groupBy({
          by: ['status', 'currency'],
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.payment.findMany({
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 5,
          select: {
            id: true,
            status: true,
            amount: true,
            currency: true,
            createdAt: true,
            booking: {
              select: {
                id: true,
                bookingCode: true,
                status: true,
                buyer: { select: { id: true, name: true, email: true } },
              },
            },
          },
        }),
        prisma.auditLog.findMany({
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 8,
          select: {
            id: true,
            action: true,
            entityType: true,
            entityId: true,
            createdAt: true,
            actor: { select: { id: true, name: true } },
          },
        }),
      ]);

    const totalsByCurrency = new Map<
      string,
      { grossCapturedAmount: number; refundedAmount: number; refundPendingAmount: number }
    >();
    for (const item of paymentSummary) {
      const totals = totalsByCurrency.get(item.currency) ?? {
        grossCapturedAmount: 0,
        refundedAmount: 0,
        refundPendingAmount: 0,
      };
      const amount = item._sum.amount ?? 0;
      if (
        item.status === 'SUCCEEDED' ||
        item.status === 'REFUND_PENDING' ||
        item.status === 'REFUNDED'
      ) {
        totals.grossCapturedAmount += amount;
      }
      if (item.status === 'REFUNDED') totals.refundedAmount += amount;
      if (item.status === 'REFUND_PENDING') totals.refundPendingAmount += amount;
      totalsByCurrency.set(item.currency, totals);
    }

    return {
      role: 'ADMIN' as const,
      users: {
        total: totalUsers,
        active: activeUsers,
        blocked: blockedUsers,
        byRole: Object.fromEntries(usersByRole.map((item) => [item.role, item._count._all])),
      },
      eventStatuses: Object.fromEntries(
        eventStatuses.map((item) => [item.status, item._count._all]),
      ),
      bookingStatuses: Object.fromEntries(
        bookingStatuses.map((item) => [item.status, item._count._all]),
      ),
      paymentSummaryByStatusAndCurrency: paymentSummary.map((item) => ({
        status: item.status,
        currency: item.currency,
        amount: item._sum.amount ?? 0,
        count: item._count._all,
      })),
      paymentTotalsByCurrency: [...totalsByCurrency.entries()].map(([currency, totals]) => ({
        currency,
        ...totals,
        netCapturedAmount: totals.grossCapturedAmount - totals.refundedAmount,
      })),
      recentPayments,
      recentActions,
    };
  }
}

export const dashboardRepository = new DashboardRepository();
