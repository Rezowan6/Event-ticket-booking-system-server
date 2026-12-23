import { NotificationType } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    notificationOutbox: {
      findMany: prismaMocks.findMany,
      updateMany: prismaMocks.updateMany,
      findUnique: prismaMocks.findUnique,
    },
  },
}));

import {
  enqueueNotification,
  notificationRepository,
} from '../src/modules/notification/notification.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');

describe('NotificationRepository', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMocks.findMany.mockResolvedValue([]);
    prismaMocks.updateMany.mockResolvedValue({ count: 1 });
    prismaMocks.findUnique.mockResolvedValue(null);
  });

  it('uses a unique logical dedupe key when enqueueing inside the caller transaction', async () => {
    const tx = {
      notificationOutbox: {
        upsert: prismaMocks.upsert,
      },
    };

    await enqueueNotification(tx as never, {
      dedupeKey: 'booking-confirmed:booking-id',
      type: NotificationType.BOOKING_CONFIRMED,
      recipientEmail: 'attendee@example.com',
      payload: { bookingCode: 'BOOK-123' },
    });

    expect(prismaMocks.upsert).toHaveBeenCalledWith({
      where: { dedupeKey: 'booking-confirmed:booking-id' },
      create: {
        dedupeKey: 'booking-confirmed:booking-id',
        type: NotificationType.BOOKING_CONFIRMED,
        recipientEmail: 'attendee@example.com',
        payload: { bookingCode: 'BOOK-123' },
      },
      update: {},
    });
  });

  it('claims due rows with a conditional state update to prevent two workers owning one row', async () => {
    const row = {
      id: 'outbox-id',
      dedupeKey: 'booking-confirmed:booking-id',
      type: NotificationType.BOOKING_CONFIRMED,
      recipientEmail: 'attendee@example.com',
      payload: { bookingCode: 'BOOK-123' },
      attempts: 1,
      lockedAt: now,
    };
    prismaMocks.findMany.mockResolvedValue([
      {
        ...row,
        status: 'PENDING',
        availableAt: new Date(now.getTime() - 1),
      },
    ]);
    prismaMocks.findUnique.mockResolvedValue(row);

    const result = await notificationRepository.claimDue(
      now,
      new Date(now.getTime() - 5 * 60_000),
      10,
    );

    expect(prismaMocks.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'outbox-id',
        status: 'PENDING',
        availableAt: { lte: now },
      },
      data: {
        status: 'PROCESSING',
        lockedAt: now,
        lastAttemptAt: now,
        attempts: { increment: 1 },
      },
    });
    expect(result).toEqual([row]);
  });

  it('moves retries beyond the provider idempotency window to DEAD instead of risking duplicate mail', async () => {
    await notificationRepository.claimDue(
      now,
      new Date(now.getTime() - 5 * 60_000),
      10,
    );

    expect(prismaMocks.updateMany).toHaveBeenCalledWith({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        lastAttemptAt: { lte: new Date(now.getTime() - 23 * 60 * 60_000) },
      },
      data: {
        status: 'DEAD',
        lockedAt: null,
        lastError: 'Provider idempotency window elapsed; manual review required',
      },
    });
  });

  it('marks a repeatedly failing notification DEAD after the bounded retry budget', async () => {
    await notificationRepository.markFailed(
      'outbox-id',
      now,
      7,
      'Resend unavailable',
      now,
    );

    expect(prismaMocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'outbox-id', status: 'PROCESSING', lockedAt: now },
        data: expect.objectContaining({
          status: 'DEAD',
          availableAt: now,
          lockedAt: null,
          lastError: 'Resend unavailable',
        }),
      }),
    );
  });
});
