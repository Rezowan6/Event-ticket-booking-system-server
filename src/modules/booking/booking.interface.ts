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

export interface BookingManagementListQuery {
  page: number;
  pageSize: number;
  status?: import('@prisma/client').BookingStatus;
  paymentStatus?: import('@prisma/client').PaymentStatus;
  currency?: string;
  search?: string;
  from?: Date;
  to?: Date;
  sortBy: 'createdAt' | 'updatedAt' | 'totalAmount' | 'bookingCode';
  sortOrder: 'asc' | 'desc';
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
