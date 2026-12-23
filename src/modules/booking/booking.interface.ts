export interface CreateBookingItemInput {
  ticketTypeId: string;
  quantity: number;
}

export interface CreateBookingInput {
  items: CreateBookingItemInput[];
}

export interface BookingListQuery {
  page: number;
  pageSize: number;
}

export interface CreateBookingRepositoryInput {
  buyerId: string;
  idempotencyKey: string;
  requestHash: string;
  bookingCode: string;
  holdExpiresAt: Date;
  now: Date;
  items: CreateBookingItemInput[];
}

export type CreateBookingRepositoryResult =
  | { kind: 'CREATED'; booking: import('./booking.repository.js').BookingRecord }
  | { kind: 'REPLAYED'; booking: import('./booking.repository.js').BookingRecord }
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
  | { kind: 'UPDATED'; booking: import('./booking.repository.js').BookingRecord };
