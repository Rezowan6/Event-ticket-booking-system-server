import { NotificationType } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  claimDue: vi.fn(),
  markSent: vi.fn(),
  markFailed: vi.fn(),
}));
const providerMocks = vi.hoisted(() => ({
  isConfigured: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../src/modules/notification/notification.repository.js', () => ({
  notificationRepository: repositoryMocks,
}));
vi.mock('../src/modules/notification/resend.email.provider.js', () => ({
  resendEmailProvider: providerMocks,
}));

import { notificationService } from '../src/modules/notification/notification.service.js';

const lockedAt = new Date('2026-12-23T12:00:00.000Z');

describe('NotificationService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    providerMocks.isConfigured.mockReturnValue(true);
    providerMocks.send.mockResolvedValue(undefined);
    repositoryMocks.claimDue.mockResolvedValue([]);
    repositoryMocks.markSent.mockResolvedValue(true);
    repositoryMocks.markFailed.mockResolvedValue(undefined);
  });

  it('leaves queued notifications untouched when Resend is not configured', async () => {
    providerMocks.isConfigured.mockReturnValue(false);

    await expect(notificationService.processDueNotifications()).resolves.toMatchObject({
      claimed: 0,
      skipped: true,
    });
    expect(repositoryMocks.claimDue).not.toHaveBeenCalled();
  });

  it('sends a validated booking confirmation and marks the outbox row sent', async () => {
    repositoryMocks.claimDue.mockResolvedValue([
      {
        id: 'outbox-id',
        dedupeKey: 'booking-confirmed:booking-id',
        type: NotificationType.BOOKING_CONFIRMED,
        recipientEmail: 'attendee@example.com',
        payload: {
          bookingCode: 'BOOK-123',
          buyerName: 'Attendee',
          events: [
            {
              title: 'Sample Event',
              startsAt: '2027-01-01T10:00:00.000Z',
              venue: 'Main Hall',
              city: 'Dhaka',
              timezone: 'Asia/Dhaka',
            },
          ],
          ticketCount: 2,
        },
        attempts: 1,
        lockedAt,
      },
    ]);

    await expect(notificationService.processDueNotifications()).resolves.toMatchObject({
      claimed: 1,
      sent: 1,
      failed: 0,
      skipped: false,
    });

    expect(providerMocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'attendee@example.com',
        subject: 'Booking confirmed — BOOK-123',
        text: expect.stringContaining('BOOK-123'),
      }),
    );
    expect(repositoryMocks.markSent).toHaveBeenCalledWith('outbox-id', lockedAt, expect.any(Date));
  });

  it('sends a refund confirmation only from the verified refund outbox event', async () => {
    repositoryMocks.claimDue.mockResolvedValue([
      {
        id: 'refund-outbox-id',
        dedupeKey: 'refund-confirmed:booking-id',
        type: NotificationType.REFUND_CONFIRMED,
        recipientEmail: 'attendee@example.com',
        payload: {
          bookingCode: 'BOOK-123',
          buyerName: 'Attendee',
        },
        attempts: 1,
        lockedAt,
      },
    ]);

    await notificationService.processDueNotifications();

    expect(providerMocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'attendee@example.com',
        idempotencyKey: 'refund-confirmed:booking-id',
        subject: 'Refund confirmed — BOOK-123',
        text: expect.stringContaining('BOOK-123'),
      }),
    );
  });

  it('records a provider failure for exponential retry without throwing the worker cycle', async () => {
    repositoryMocks.claimDue.mockResolvedValue([
      {
        id: 'outbox-id',
        dedupeKey: 'booking-confirmed:booking-id',
        type: NotificationType.BOOKING_CONFIRMED,
        recipientEmail: 'attendee@example.com',
        payload: {
          bookingCode: 'BOOK-123',
          buyerName: 'Attendee',
          events: [
            {
              title: 'Sample Event',
              startsAt: '2027-01-01T10:00:00.000Z',
              venue: 'Main Hall',
              city: 'Dhaka',
              timezone: 'Asia/Dhaka',
            },
          ],
          ticketCount: 1,
        },
        attempts: 2,
        lockedAt,
      },
    ]);
    providerMocks.send.mockRejectedValue(new Error('Resend unavailable'));

    await expect(notificationService.processDueNotifications()).resolves.toMatchObject({
      claimed: 1,
      sent: 0,
      failed: 1,
    });
    expect(repositoryMocks.markFailed).toHaveBeenCalledWith(
      'outbox-id',
      lockedAt,
      2,
      'Resend unavailable',
      expect.any(Date),
    );
  });
});
