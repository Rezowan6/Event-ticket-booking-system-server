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
