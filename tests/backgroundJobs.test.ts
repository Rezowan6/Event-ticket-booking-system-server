import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jobMocks = vi.hoisted(() => ({
  expirePendingBookings: vi.fn(),
  processDueNotifications: vi.fn(),
  reconcileDuePayments: vi.fn(),
}));

vi.mock('../src/configs/env.js', () => ({
  env: {
    BACKGROUND_JOBS_ENABLED: true,
    JOB_POLL_INTERVAL_MS: 15_000,
    JOB_BATCH_SIZE: 25,
  },
}));
vi.mock('../src/modules/booking/booking.service.js', () => ({
  bookingService: { expirePendingBookings: jobMocks.expirePendingBookings },
}));
vi.mock('../src/modules/notification/notification.service.js', () => ({
  notificationService: { processDueNotifications: jobMocks.processDueNotifications },
}));
vi.mock('../src/modules/payment/gateways/stripe/stripe.reconciliation.service.js', () => ({
  stripeReconciliationService: { reconcileDuePayments: jobMocks.reconcileDuePayments },
}));
vi.mock('../src/utils/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { startBackgroundJobs, stopBackgroundJobs } from '../src/jobs/backgroundJobs.js';

describe('background job lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    jobMocks.expirePendingBookings.mockResolvedValue({ expired: 0 });
    jobMocks.processDueNotifications.mockResolvedValue({ claimed: 0, sent: 0, failed: 0 });
    jobMocks.reconcileDuePayments.mockResolvedValue({ inspected: 0, reconciled: 0, failed: 0 });
  });

  afterEach(async () => {
    await stopBackgroundJobs();
    vi.useRealTimers();
  });

  it('starts one non-overlapping cycle even when startup is called more than once', async () => {
    startBackgroundJobs();
    startBackgroundJobs();

    await stopBackgroundJobs();

    expect(jobMocks.expirePendingBookings).toHaveBeenCalledOnce();
    expect(jobMocks.reconcileDuePayments).toHaveBeenCalledOnce();
    expect(jobMocks.processDueNotifications).toHaveBeenCalledOnce();
  });

  it('waits for an active worker cycle before shutdown completes', async () => {
    let releaseJob: (() => void) | undefined;
    jobMocks.expirePendingBookings.mockReturnValue(
      new Promise<void>((resolve) => {
        releaseJob = resolve;
      }),
    );

    startBackgroundJobs();
    await Promise.resolve();

    let stopped = false;
    const stopPromise = stopBackgroundJobs().then(() => {
      stopped = true;
    });

    await Promise.resolve();
    expect(stopped).toBe(false);

    releaseJob?.();
    await stopPromise;
    expect(stopped).toBe(true);
  });
});
