import { beforeEach, describe, expect, it, vi } from 'vitest';

const transactionMocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  createAuditLog: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    $transaction: transactionMocks.transaction,
  },
}));

import { eventRepository } from '../src/modules/event/event.repository.js';

const eventRecord = {
  id: 'event-id',
  organizerId: 'organizer-id',
  title: 'Sample Event',
  category: 'conference',
  status: 'DRAFT',
};

describe('EventRepository critical action audit', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    transactionMocks.createEvent.mockResolvedValue(eventRecord);
    transactionMocks.updateEvent.mockResolvedValue(eventRecord);
    transactionMocks.createAuditLog.mockResolvedValue({});
    transactionMocks.transaction.mockImplementation((callback) =>
      callback({
        event: {
          create: transactionMocks.createEvent,
          update: transactionMocks.updateEvent,
        },
        auditLog: {
          create: transactionMocks.createAuditLog,
        },
      }),
    );
  });

  it('writes EVENT_CREATED in the same transaction as organizer event creation', async () => {
    await eventRepository.create({
      organizerId: 'organizer-id',
      slug: 'sample-event',
      title: 'Sample Event',
      category: 'conference',
      description: 'Description',
      venue: 'Main Hall',
      city: 'Dhaka',
      startsAt: new Date('2027-01-01T10:00:00.000Z'),
      endsAt: new Date('2027-01-01T12:00:00.000Z'),
      timezone: 'Asia/Dhaka',
    });

    expect(transactionMocks.createAuditLog).toHaveBeenCalledWith({
      data: {
        actorId: 'organizer-id',
        action: 'EVENT_CREATED',
        entityType: 'EVENT',
        entityId: 'event-id',
        metadata: {
          title: 'Sample Event',
          category: 'conference',
          initialStatus: 'DRAFT',
        },
      },
    });
  });

  it('writes EVENT_UPDATED with changed field names in the same transaction', async () => {
    await eventRepository.update('event-id', 'organizer-id', {
      title: 'Updated Event',
      city: 'Chattogram',
    });

    expect(transactionMocks.updateEvent).toHaveBeenCalled();
    expect(transactionMocks.createAuditLog).toHaveBeenCalledWith({
      data: {
        actorId: 'organizer-id',
        action: 'EVENT_UPDATED',
        entityType: 'EVENT',
        entityId: 'event-id',
        metadata: {
          changedFields: ['title', 'city'],
        },
      },
    });
  });
});
