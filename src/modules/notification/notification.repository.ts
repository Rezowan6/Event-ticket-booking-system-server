import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { getExponentialBackoffMs } from '../../utils/backoff.util.js';
import { IDEMPOTENCY_RETRY_WINDOW_MS } from '../../utils/idempotency.util.js';
import type { ClaimedNotification, EnqueueNotificationInput } from './notification.interface.js';

const MAX_ATTEMPTS = 7;

export async function enqueueNotification(
  tx: Prisma.TransactionClient,
  input: EnqueueNotificationInput,
): Promise<void> {
  await tx.notificationOutbox.upsert({
    where: { dedupeKey: input.dedupeKey },
    create: {
      dedupeKey: input.dedupeKey,
      type: input.type,
      recipientEmail: input.recipientEmail,
      payload: input.payload,
    },
    update: {},
  });
}

export class NotificationRepository {
  async claimDue(
    now: Date,
    staleBefore: Date,
    batchSize: number,
  ): Promise<ClaimedNotification[]> {
    const providerIdempotencyCutoff = new Date(now.getTime() - IDEMPOTENCY_RETRY_WINDOW_MS);
    await prisma.notificationOutbox.updateMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        lastAttemptAt: { lte: providerIdempotencyCutoff },
      },
      data: {
        status: 'DEAD',
        lockedAt: null,
        lastError: 'Provider idempotency window elapsed; manual review required',
      },
    });

    const candidates = await prisma.notificationOutbox.findMany({
      where: {
        AND: [
          {
            OR: [
              { status: 'PENDING', availableAt: { lte: now } },
              {
                status: 'PROCESSING',
                OR: [{ lockedAt: null }, { lockedAt: { lte: staleBefore } }],
              },
            ],
          },
          {
            OR: [
              { lastAttemptAt: null },
              { lastAttemptAt: { gt: providerIdempotencyCutoff } },
            ],
          },
        ],
      },
      select: {
        id: true,
        dedupeKey: true,
        type: true,
        recipientEmail: true,
        payload: true,
        attempts: true,
        lockedAt: true,
        status: true,
      },
      orderBy: [{ availableAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: batchSize,
    });

    const claimed: ClaimedNotification[] = [];
    for (const candidate of candidates) {
      const lockCondition =
        candidate.status === 'PENDING'
          ? { status: 'PENDING' as const, availableAt: { lte: now } }
          : {
              status: 'PROCESSING' as const,
              OR: [{ lockedAt: null }, { lockedAt: { lte: staleBefore } }],
            };

      const result = await prisma.notificationOutbox.updateMany({
        where: { id: candidate.id, ...lockCondition },
        data: {
          status: 'PROCESSING',
          lockedAt: now,
          lastAttemptAt: now,
          attempts: { increment: 1 },
        },
      });

      if (result.count !== 1) continue;

      const row = await prisma.notificationOutbox.findUnique({
        where: { id: candidate.id },
        select: {
          id: true,
          dedupeKey: true,
          type: true,
          recipientEmail: true,
          payload: true,
          attempts: true,
          lockedAt: true,
        },
      });
      if (row) claimed.push(row);
    }

    return claimed;
  }

  async markSent(id: string, lockedAt: Date, now: Date): Promise<boolean> {
    const result = await prisma.notificationOutbox.updateMany({
      where: { id, status: 'PROCESSING', lockedAt },
      data: {
        status: 'SENT',
        sentAt: now,
        lockedAt: null,
        lastError: null,
      },
    });
    return result.count === 1;
  }

  async markFailed(
    id: string,
    lockedAt: Date,
    attempts: number,
    errorMessage: string,
    now: Date,
  ): Promise<boolean> {
    const dead = attempts >= MAX_ATTEMPTS;
    const backoffMs = getExponentialBackoffMs(attempts, 15 * 60_000, 6 * 60 * 60_000);
    const result = await prisma.notificationOutbox.updateMany({
      where: { id, status: 'PROCESSING', lockedAt },
      data: {
        status: dead ? 'DEAD' : 'PENDING',
        availableAt: dead ? now : new Date(now.getTime() + backoffMs),
        lockedAt: null,
        lastError: errorMessage.slice(0, 500),
      },
    });
    return dead && result.count === 1;
  }
}

export const notificationRepository = new NotificationRepository();
