import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  create: vi.fn(),
  findPublicById: vi.fn(),
  findOrganizerById: vi.fn(),
  listOrganizerEvents: vi.fn(),
  listPublicEvents: vi.fn(),
  listAdminEvents: vi.fn(),
  update: vi.fn(),
  publish: vi.fn(),
  cancel: vi.fn(),
  deleteDraft: vi.fn(),
}));

vi.mock('../src/modules/event/event.repository.js', () => ({
  eventRepository: repositoryMocks,
}));

import { eventService } from '../src/modules/event/event.service.js';

describe('EventService - Phase 7', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('passes validated public discovery filters to the repository', async () => {
    const query = {
      search: 'tech',
      city: 'Dhaka',
      category: 'conference' as const,
      from: '2027-01-01T00:00:00Z',
      to: '2027-01-31T00:00:00Z',
      availableOnly: true,
      sortBy: 'title' as const,
      sortOrder: 'desc' as const,
      page: 2,
      pageSize: 20,
    };
    repositoryMocks.listPublicEvents.mockResolvedValue({
      data: [],
      meta: { page: 2, pageSize: 20, totalItems: 0, totalPages: 0 },
    });

    await expect(eventService.listPublicEvents(query)).resolves.toEqual({
      data: [],
      meta: { page: 2, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    expect(repositoryMocks.listPublicEvents).toHaveBeenCalledWith(query);
  });

  it('delegates Admin event filters to the paginated repository query', async () => {
    const query = {
      status: 'PUBLISHED' as const,
      category: 'conference' as const,
      sortBy: 'createdAt' as const,
      sortOrder: 'desc' as const,
      page: 1,
      pageSize: 10,
    };
    const result = {
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    };
    repositoryMocks.listAdminEvents.mockResolvedValue(result);

    await expect(eventService.listAdminEvents(query)).resolves.toEqual(result);
    expect(repositoryMocks.listAdminEvents).toHaveBeenCalledWith(query);
  });

  it('does not expose unpublished events publicly', async () => {
    repositoryMocks.findPublicById.mockResolvedValue(null);

    await expect(eventService.getPublicEvent('event-id')).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  });

  it('does not expose another organizer event', async () => {
    repositoryMocks.findOrganizerById.mockResolvedValue(null);

    await expect(eventService.getOrganizerEvent('event-id', 'organizer-a')).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });

    expect(repositoryMocks.findOrganizerById).toHaveBeenCalledWith('event-id', 'organizer-a');
  });

  it('rejects invalid event date range', async () => {
    await expect(
      eventService.createEvent('organizer-a', {
        title: 'Test Event',
        category: 'concert',
        description: 'A test event description',
        venue: 'Test Venue',
        city: 'Dhaka',
        startsAt: '2027-01-10T12:00:00Z',
        endsAt: '2027-01-10T11:00:00Z',
        timezone: 'Asia/Dhaka',
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'DOMAIN_ERROR',
    });

    expect(repositoryMocks.create).not.toHaveBeenCalled();
  });

  it('rejects invalid timezone', async () => {
    await expect(
      eventService.createEvent('organizer-a', {
        title: 'Test Event',
        category: 'concert',
        description: 'A test event description',
        venue: 'Test Venue',
        city: 'Dhaka',
        startsAt: '2027-01-10T12:00:00Z',
        endsAt: '2027-01-10T14:00:00Z',
        timezone: 'Invalid/Timezone',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('rejects update of cancelled event', async () => {
    repositoryMocks.findOrganizerById.mockResolvedValue({
      id: 'event-id',
      status: 'CANCELLED',
    });

    await expect(
      eventService.updateEvent('event-id', 'organizer-a', {
        title: 'Updated Event',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });

    expect(repositoryMocks.update).not.toHaveBeenCalled();
  });

  it('rejects publishing an event in invalid state', async () => {
    repositoryMocks.publish.mockResolvedValue({
      kind: 'INVALID_STATE',
      status: 'PUBLISHED',
    });

    await expect(eventService.publishEvent('event-id', 'organizer-a')).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('rejects cancellation when active bookings exist', async () => {
    repositoryMocks.cancel.mockResolvedValue({
      kind: 'HAS_ACTIVE_BOOKINGS',
    });

    await expect(eventService.cancelEvent('event-id', 'organizer-a')).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('rejects deletion when historical booking exists', async () => {
    repositoryMocks.deleteDraft.mockResolvedValue({
      kind: 'HAS_HISTORY',
    });

    await expect(eventService.deleteEvent('event-id', 'organizer-a')).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('returns success after a valid deletion', async () => {
    repositoryMocks.deleteDraft.mockResolvedValue({
      kind: 'DELETED',
    });

    await expect(eventService.deleteEvent('event-id', 'organizer-a')).resolves.toEqual({
      deleted: true,
      eventId: 'event-id',
    });
  });
});
