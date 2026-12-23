import { env } from '../../configs/env.js';

export interface SendEmailInput {
  to: string;
  idempotencyKey: string;
  subject: string;
  html: string;
  text: string;
}

export class ResendEmailProvider {
  isConfigured(): boolean {
    return Boolean(env.RESEND_API_KEY.trim() && env.EMAIL_FROM.trim());
  }

  async send(input: SendEmailInput): Promise<void> {
    const apiKey = env.RESEND_API_KEY.trim();
    const from = env.EMAIL_FROM.trim();
    if (!apiKey || !from) {
      throw new Error('Resend email provider is not configured');
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Resend email delivery failed with HTTP ${response.status}`);
    }
  }
}

export const resendEmailProvider = new ResendEmailProvider();
