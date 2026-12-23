import type { CookieOptions } from 'express';
import { env } from './env.js';

export const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  path: '/api/v1/auth',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

export const clearRefreshCookieOptions: CookieOptions = {
  ...refreshCookieOptions,
  maxAge: 0,
};
