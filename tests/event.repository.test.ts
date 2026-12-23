import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  eventFindMany: vi.fn(),
  eventCount: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    event: {
      findMany: prismaMocks.eventFindMany,
      count: prismaMocks.eventCount,
    },
    $transaction: prismaMocks.transaction,
  },
}));

import { eventRepository } from '../src/modules/event/event.repository.js';

describe('EventRepository.listPublicEvents - Phase 9', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.eventFindMany.mockResolvedValue([]);
    prismaMocks.eventCount.mockResolvedValue(0);
    prismaMocks.transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
  });

  it('scopes every public query to published events and returns pagination metadata', async () => {
    const result = await eventRepository.listPublicEvents({
      availableOnly: false,
      sortBy: 'startsAt',
      sortOrder: 'asc',
      page: 1,
      pageSize: 12,
    });

    expect(prismaMocks.eventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'PUBLISHED' },
        skip: 0,
        take: 12,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(prismaMocks.eventCount).toHaveBeenCalledWith({
      where: { status: 'PUBLISHED' },
    });
    expect(prismaMocks.transaction).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ isolationLevel: 'RepeatableRead' }),
    );
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 12,
      totalItems: 0,
      totalPages: 0,
    });
  });

  it('combines search, city, category and date filters in one public where clause', async () => {
    await eventRepository.listPublicEvents({
      search: 'tech',
      city: 'Dhaka',
      category: 'conference',
      from: '2027-01-01T00:00:00.000Z',
      to: '2027-01-31T00:00:00.000Z',
      availableOnly: false,
      sortBy: 'title',
      sortOrder: 'desc',
      page: 2,
      pageSize: 20,
    });

    const call = prismaMocks.eventFindMany.mock.calls[0]?.[0] as {
      where: Record<string, unknown>;
      orderBy: unknown[];
      skip: number;
      take: number;
    };
    expect(call.where).toMatchObject({
      status: 'PUBLISHED',
      category: 'conference',
      city: { equals: 'Dhaka', mode: 'insensitive' },
      startsAt: {
        gte: new Date('2027-01-01T00:00:00.000Z'),
        lte: new Date('2027-01-31T00:00:00.000Z'),
      },
    });
    expect(call.where.OR).toHaveLength(4);
    expect(call.orderBy).toEqual([{ title: 'desc' }, { id: 'asc' }]);
    expect(call.skip).toBe(20);
    expect(call.take).toBe(20);
  });

  it('requires active, in-stock ticket types inside their current sales windows when requested', async () => {
    await eventRepository.listPublicEvents({
      availableOnly: true,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      page: 1,
      pageSize: 12,
    });

    const call = prismaMocks.eventFindMany.mock.calls[0]?.[0] as {
      where: { ticketTypes?: { some: Record<string, unknown> } };
    };
    expect(call.where.ticketTypes?.some).toMatchObject({
      isActive: true,
      availableQuantity: { gt: 0 },
    });
    expect(call.where.ticketTypes?.some.AND).toHaveLength(2);
  });
});
