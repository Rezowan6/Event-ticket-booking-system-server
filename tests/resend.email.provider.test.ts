import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/configs/env.js', () => ({
  env: {
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'tickets@example.com',
  },
}));

import { resendEmailProvider } from '../src/modules/notification/resend.email.provider.js';

describe('ResendEmailProvider', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
  });

  it('sends the stable outbox idempotency key to Resend', async () => {
    await resendEmailProvider.send({
      to: 'attendee@example.com',
      idempotencyKey: 'booking-confirmed:booking-id',
      subject: 'Booking confirmed',
      html: '<p>Confirmed</p>',
      text: 'Confirmed',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer re_test_key',
          'Content-Type': 'application/json',
          'Idempotency-Key': 'booking-confirmed:booking-id',
        },
        body: expect.stringContaining('attendee@example.com'),
      }),
    );
  });

  it('fails closed when Resend returns a non-success response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429 });

    await expect(
      resendEmailProvider.send({
        to: 'attendee@example.com',
        idempotencyKey: 'booking-confirmed:booking-id',
        subject: 'Booking confirmed',
        html: '<p>Confirmed</p>',
        text: 'Confirmed',
      }),
    ).rejects.toThrow('HTTP 429');
  });
});
