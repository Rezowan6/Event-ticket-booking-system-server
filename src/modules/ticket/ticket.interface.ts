import type { TicketStatus } from '@prisma/client';

export interface TicketListQuery {
  page: number;
  pageSize: number;
  status?: TicketStatus;
}

export interface CheckInTicketInput {
  ticketCode: string;
}

export interface CheckInRepositoryInput {
  eventId: string;
  organizerId: string;
  ticketCode: string;
  now: Date;
}

export type CheckInRepositoryResult =
  | { kind: 'EVENT_NOT_FOUND' }
  | { kind: 'EVENT_NOT_OPEN' }
  | { kind: 'TICKET_NOT_FOUND' }
  | { kind: 'TICKET_NOT_ACTIVE' }
  | { kind: 'BOOKING_NOT_CONFIRMED' }
  | { kind: 'PAYMENT_NOT_SUCCEEDED' }
  | { kind: 'ALREADY_CHECKED_IN' }
  | { kind: 'CHECKED_IN'; ticket: CheckedInTicket };

export interface CheckedInTicket {
  id: string;
  status: TicketStatus;
  checkedInAt: Date | null;
  event: { id: string; title: string; startsAt: Date; endsAt: Date };
  owner: { id: string; name: string; email: string };
  bookingItem: { ticketNameSnapshot: string; booking: { bookingCode: string } };
}
