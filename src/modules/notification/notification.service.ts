import { NotificationType } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../configs/env.js';
import { logger } from '../../utils/logger.js';
import { notificationRepository } from './notification.repository.js';
import { resendEmailProvider } from './resend.email.provider.js';
import type { ClaimedNotification } from './notification.interface.js';

const bookingConfirmedSchema = z.object({
  bookingCode: z.string().min(1).max(32),
  buyerName: z.string().min(1).max(120),
  events: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        startsAt: z.string().datetime(),
        venue: z.string().min(1).max(200),
        city: z.string().min(1).max(100),
        timezone: z.string().min(1).max(64),
      }),
    )
    .min(1),
  ticketCount: z.number().int().nonnegative(),
});

const MAX_EMAIL_BATCH_SIZE = 10;

const refundConfirmedSchema = z.object({
  bookingCode: z.string().min(1).max(32),
  buyerName: z.string().min(1).max(120),
});

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

function renderBookingConfirmed(notification: ClaimedNotification) {
  const payload = bookingConfirmedSchema.parse(notification.payload);
  const eventLines = payload.events
    .map((event) => {
      const date = new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: event.timezone,
      }).format(new Date(event.startsAt));
      return `<li><strong>${escapeHtml(event.title)}</strong> — ${escapeHtml(date)}; ${escapeHtml(event.venue)}, ${escapeHtml(event.city)}</li>`;
    })
    .join('');

  return {
    subject: `Booking confirmed — ${payload.bookingCode}`,
    html: `<h1>Your booking is confirmed</h1><p>Hello ${escapeHtml(payload.buyerName)},</p><p>Your payment was verified and your booking is confirmed.</p><p><strong>Booking code:</strong> ${escapeHtml(payload.bookingCode)}</p><p><strong>Tickets:</strong> ${payload.ticketCount}</p><h2>Event details</h2><ul>${eventLines}</ul><p>Sign in to your account to view your tickets and QR codes.</p>`,
    text: `Your booking is confirmed. Booking code: ${payload.bookingCode}. Tickets: ${payload.ticketCount}. Sign in to your account to view your tickets and QR codes.`,
  };
}

function renderRefundConfirmed(notification: ClaimedNotification) {
  const payload = refundConfirmedSchema.parse(notification.payload);
  return {
    subject: `Refund confirmed — ${payload.bookingCode}`,
    html: `<h1>Your refund is confirmed</h1><p>Hello ${escapeHtml(payload.buyerName)},</p><p>The payment refund for booking <strong>${escapeHtml(payload.bookingCode)}</strong> has been confirmed by the payment provider.</p><p>Sign in to your account to view the latest booking status.</p>`,
    text: `The refund for booking ${payload.bookingCode} has been confirmed. Sign in to your account to view the latest booking status.`,
  };
}

function renderNotification(notification: ClaimedNotification) {
  switch (notification.type) {
    case NotificationType.BOOKING_CONFIRMED:
      return renderBookingConfirmed(notification);
    case NotificationType.REFUND_CONFIRMED:
      return renderRefundConfirmed(notification);
    default: {
      const exhaustive: never = notification.type;
      throw new Error(`Unsupported notification type: ${exhaustive}`);
    }
  }
}

export class NotificationService {
  async processDueNotifications(now = new Date(), batchSize = env.JOB_BATCH_SIZE) {
    if (!resendEmailProvider.isConfigured()) {
      return { claimed: 0, sent: 0, failed: 0, skipped: true };
    }

    const staleBefore = new Date(
      now.getTime() - env.JOB_STALE_LOCK_MINUTES * 60_000,
    );
    const notifications = await notificationRepository.claimDue(
      now,
      staleBefore,
      Math.min(batchSize, MAX_EMAIL_BATCH_SIZE),
    );

    let sent = 0;
    let failed = 0;
    for (const notification of notifications) {
      const lockedAt = notification.lockedAt;
      if (!lockedAt) continue;

      try {
        const email = renderNotification(notification);
        await resendEmailProvider.send({
          to: notification.recipientEmail,
          idempotencyKey: notification.dedupeKey,
          ...email,
        });
        const marked = await notificationRepository.markSent(
          notification.id,
          lockedAt,
          new Date(),
        );
        if (marked) sent += 1;
      } catch (error) {
        failed += 1;
        const dead = await notificationRepository.markFailed(
          notification.id,
          lockedAt,
          notification.attempts,
          error instanceof Error ? error.message : 'Unknown notification delivery error',
          new Date(),
        );
        logger.error(
          {
            err: error,
            notificationId: notification.id,
            attempts: notification.attempts,
            deadLetter: dead,
          },
          dead
            ? 'Notification exhausted its retry budget and requires operator review'
            : 'Notification delivery failed and a retry was scheduled',
        );
      }
    }

    return { claimed: notifications.length, sent, failed, skipped: false };
  }
}

export const notificationService = new NotificationService();
