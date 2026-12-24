import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    PORT: z.coerce.number().int().positive().default(5000),

    FRONTEND_URL: z.string().url(),
    API_BASE_URL: z.string().url(),

    DATABASE_URL: z.string().min(1).optional(),
    DIRECT_URL: z.string().min(1).optional(),

    ACCESS_TOKEN_SECRET: z.string().min(32),
    REFRESH_TOKEN_SECRET: z.string().min(32),

    ACCESS_TOKEN_EXPIRES_IN: z.string().default('15m'),
    REFRESH_TOKEN_EXPIRES_IN: z.string().default('7d'),

    COOKIE_NAME: z.string().default('refreshToken'),

    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default(isProduction ? 'true' : 'false')
      .transform((value) => value === 'true'),

    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default(isProduction ? 'none' : 'lax'),

    COOKIE_DOMAIN: z.string().optional().default(''),

    GOOGLE_CLIENT_ID: z.string().optional().default(''),

    STRIPE_SECRET_KEY: z.string().optional().default(''),
    STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),

    STRIPE_MODE: z.enum(['test', 'live']).default('test'),

    STRIPE_CURRENCY: z.string().default('usd'),

    STRIPE_CHECKOUT_SESSION_MINUTES: z.coerce.number().int().min(35).max(1440).default(65),

    BOOKING_HOLD_MINUTES: z.coerce.number().int().positive().default(30),

    MAX_TICKETS_PER_BOOKING: z.coerce.number().int().positive().default(10),

    EMAIL_FROM: z.string().email().optional().or(z.literal('')).default(''),

    RESEND_API_KEY: z.string().optional().default(''),

    BACKGROUND_JOBS_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),

    JOB_POLL_INTERVAL_MS: z.coerce.number().int().min(5_000).max(300_000).default(15_000),

    JOB_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(25),

    JOB_STALE_LOCK_MINUTES: z.coerce.number().int().min(5).max(60).default(5),

    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .superRefine((value, ctx) => {
    const hasEmailKey = value.RESEND_API_KEY.trim().length > 0;

    const hasFromAddress = value.EMAIL_FROM.trim().length > 0;

    if (hasEmailKey !== hasFromAddress) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY and EMAIL_FROM must be configured together',
      });
    }

    if (value.NODE_ENV === 'production' && value.BACKGROUND_JOBS_ENABLED && !hasEmailKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'Production background jobs require Resend API key and EMAIL_FROM',
      });
    }

    // The current production frontend and backend use different sites.
    // Cross-site refresh cookies require Secure + SameSite=None.
    if (value.NODE_ENV === 'production') {
      if (!value.COOKIE_SECURE) {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true in production',
        });
      }

      if (value.COOKIE_SAME_SITE !== 'none') {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SAME_SITE'],
          message: 'COOKIE_SAME_SITE must be none for the cross-site production setup',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;

    console.error('Invalid environment configuration:', formatted);

    throw new Error('Invalid environment configuration. See logs for details.');
  }

  return parsed.data;
}

export const env = loadEnv();
