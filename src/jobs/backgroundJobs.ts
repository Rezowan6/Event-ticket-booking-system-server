import { bookingService } from '../modules/booking/booking.service.js';
import { notificationService } from '../modules/notification/notification.service.js';
import { stripeReconciliationService } from '../modules/payment/gateways/stripe/stripe.reconciliation.service.js';
import { env } from '../configs/env.js';
import { logger } from '../utils/logger.js';

const MAX_BOOKING_EXPIRY_BATCH_SIZE = 10;

let interval: NodeJS.Timeout | null = null;
let activeRun: Promise<void> | null = null;

async function runTask<T>(name: string, task: () => Promise<T>): Promise<void> {
  try {
    const result = await task();
    if (
      typeof result === 'object' &&
      result !== null &&
      'skipped' in result &&
      result.skipped === true
    ) {
      return;
    }
    logger.info({ job: name, result }, 'Background job completed');
  } catch (error) {
    logger.error({ err: error, job: name }, 'Background job failed; next scheduled run will retry');
  }
}

async function runCycle(): Promise<void> {
  if (activeRun) return activeRun;

  activeRun = Promise.all([
    runTask('booking-hold-expiry', () =>
      bookingService.expirePendingBookings(
        new Date(),
        Math.min(env.JOB_BATCH_SIZE, MAX_BOOKING_EXPIRY_BATCH_SIZE),
      ),
    ),
    runTask('stripe-checkout-reconciliation', () =>
      stripeReconciliationService.reconcileDuePayments(new Date(), env.JOB_BATCH_SIZE),
    ),
    runTask('notification-outbox-delivery', () =>
      notificationService.processDueNotifications(new Date(), env.JOB_BATCH_SIZE),
    ),
  ]).then(() => undefined);

  try {
    await activeRun;
  } finally {
    activeRun = null;
  }
}

export function startBackgroundJobs(): void {
  if (!env.BACKGROUND_JOBS_ENABLED) {
    logger.warn('Background jobs are disabled by configuration');
    return;
  }
  if (interval) return;

  logger.info(
    {
      pollIntervalMs: env.JOB_POLL_INTERVAL_MS,
      batchSize: env.JOB_BATCH_SIZE,
    },
    'Starting background jobs',
  );

  void runCycle();
  interval = setInterval(() => {
    void runCycle();
  }, env.JOB_POLL_INTERVAL_MS);
  interval.unref();
}

export async function stopBackgroundJobs(): Promise<void> {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
  if (activeRun) await activeRun;
}
