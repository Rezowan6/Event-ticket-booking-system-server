import type { UserRole } from '@prisma/client';
import { ApiError } from '../../utils/ApiError.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import type { TicketListQuery } from './ticket.interface.js';
import { ticketRepository } from './ticket.repository.js';

export class TicketService {
  async listMyTickets(ownerId: string, query: TicketListQuery) {
    const result = await ticketRepository.listMine(ownerId, query);
    return {
      ...result,
      data: result.data.map(({ ticketCode, ...ticket }) => ({
        ...ticket,
        qrPayload:
          ticket.status === 'ACTIVE' &&
          ticket.bookingItem.booking.status === 'CONFIRMED' &&
          ticket.bookingItem.booking.payments.some((payment) => payment.status === 'SUCCEEDED')
            ? ticketCode
            : null,
      })),
    };
  }

  async getMyTicket(ticketId: string, ownerId: string) {
    const ticket = await ticketRepository.findMine(ticketId, ownerId);
    if (!ticket) throw ApiError.notFound('Ticket not found');

    const { ticketCode, ...publicTicket } = ticket;
    return {
      ...publicTicket,
      qrPayload:
        ticket.status === 'ACTIVE' &&
        ticket.bookingItem.booking.status === 'CONFIRMED' &&
        ticket.bookingItem.booking.payments.some((payment) => payment.status === 'SUCCEEDED')
          ? ticketCode
          : null,
    };
  }

  async listEventTickets(
    eventId: string,
    userId: string,
    role: UserRole,
    query: TicketListQuery,
  ) {
    const result = await ticketRepository.listForEvent(
      eventId,
      role === 'ADMIN' ? null : userId,
      query,
    );
    if (!result) throw ApiError.notFound('Event not found');
    return result;
  }

  async checkInTicket(eventId: string, organizerId: string, ticketCode: string) {
    try {
      const result = await ticketRepository.checkIn({
        eventId,
        organizerId,
        ticketCode,
        now: new Date(),
      });

      if (result.kind === 'EVENT_NOT_FOUND') throw ApiError.notFound('Event not found');
      if (result.kind === 'EVENT_NOT_OPEN') {
        throw ApiError.conflict('Check-in is available only while the event is in progress');
      }
      if (result.kind === 'TICKET_NOT_FOUND') throw ApiError.notFound('Valid ticket not found');
      if (result.kind === 'TICKET_NOT_ACTIVE') {
        throw ApiError.conflict('Ticket is cancelled or not active');
      }
      if (result.kind === 'BOOKING_NOT_CONFIRMED') {
        throw ApiError.conflict('Ticket booking is not confirmed');
      }
      if (result.kind === 'PAYMENT_NOT_SUCCEEDED') {
        throw ApiError.conflict('Ticket payment is not confirmed');
      }
      if (result.kind === 'ALREADY_CHECKED_IN') {
        throw ApiError.conflict('Ticket has already been checked in');
      }

      return result.ticket;
    } catch (error) {
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.conflict('Ticket state changed concurrently. Scan the ticket again');
      }
      throw error;
    }
  }
}

export const ticketService = new TicketService();
