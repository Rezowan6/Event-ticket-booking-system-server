import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listEvents: vi.fn(),
  listBookings: vi.fn(),
}));

vi.mock('../src/modules/event/event.admin.repository.js', () => ({
  eventAdminRepository: { listEvents: repositoryMocks.listEvents },
}));
vi.mock('../src/modules/booking/booking.admin.repository.js', () => ({
  bookingAdminRepository: { listBookings: repositoryMocks.listBookings },
}));

import { eventAdminService } from '../src/modules/event/event.admin.service.js';
import { bookingAdminService } from '../src/modules/booking/booking.admin.service.js';

describe('Admin list services', () => {
  beforeEach(() => vi.resetAllMocks());

  it('delegates validated event filters to the event repository', async () => {
    const query = { page: 2, pageSize: 20, sortBy: 'startsAt', sortOrder: 'asc' } as const;
    const result = { data: [], meta: { page: 2, pageSize: 20, totalItems: 0, totalPages: 0 } };
    repositoryMocks.listEvents.mockResolvedValue(result);

    await expect(eventAdminService.listEvents(query)).resolves.toBe(result);
    expect(repositoryMocks.listEvents).toHaveBeenCalledWith(query);
  });

  it('delegates booking filters to the booking repository', async () => {
    const query = { page: 1, pageSize: 10, status: 'PAYMENT_REVIEW' } as const;
    const result = { data: [], meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 } };
    repositoryMocks.listBookings.mockResolvedValue(result);

    await expect(bookingAdminService.listBookings(query)).resolves.toBe(result);
    expect(repositoryMocks.listBookings).toHaveBeenCalledWith(query);
  });
});
