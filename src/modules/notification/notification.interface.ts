import type { NotificationType, Prisma } from '@prisma/client';

export interface EnqueueNotificationInput {
  dedupeKey: string;
  type: NotificationType;
  recipientEmail: string;
  payload: Prisma.InputJsonValue;
}

export interface BookingConfirmedNotificationPayload {
  bookingCode: string;
  buyerName: string;
  events: Array<{
    title: string;
    startsAt: string;
    venue: string;
    city: string;
    timezone: string;
  }>;
  ticketCount: number;
}

export interface RefundConfirmedNotificationPayload {
  bookingCode: string;
  buyerName: string;
}

export interface ClaimedNotification {
  id: string;
  dedupeKey: string;
  type: NotificationType;
  recipientEmail: string;
  payload: Prisma.JsonValue;
  attempts: number;
  lockedAt: Date | null;
}
