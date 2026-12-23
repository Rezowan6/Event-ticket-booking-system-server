import { bookingAdminRepository } from './booking.admin.repository.js';
import type { AdminBookingListQuery } from './booking.admin.validation.js';

export class BookingAdminService {
  listBookings(query: AdminBookingListQuery) {
    return bookingAdminRepository.listBookings(query);
  }
}

export const bookingAdminService = new BookingAdminService();
