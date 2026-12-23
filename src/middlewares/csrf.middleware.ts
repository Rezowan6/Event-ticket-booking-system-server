import type { RequestHandler } from 'express';
import { env } from '../configs/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Origin / Referer check for cookie-authenticated endpoints (refresh, logout).
 * Apply on POST /auth/refresh and POST /auth/logout in Phase 4.
 */
export const csrfProtection: RequestHandler = (req, _res, next) => {
  try {
    const origin = req.get('origin');
    const referer = req.get('referer');

    if (!origin && !referer) {
      if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
        next();
        return;
      }
      throw ApiError.forbidden('Missing Origin header');
    }

    const allowedOrigin = new URL(env.FRONTEND_URL).origin;
    const matchesAllowedOrigin = (value: string): boolean => {
      try {
        const parsed = new URL(value);
        return (
          parsed.origin === allowedOrigin &&
          parsed.username.length === 0 &&
          parsed.password.length === 0
        );
      } catch {
        return false;
      }
    };

    if (origin) {
      if (!matchesAllowedOrigin(origin)) {
        throw ApiError.forbidden('Invalid Origin');
      }
      next();
      return;
    }

    if (referer && matchesAllowedOrigin(referer)) {
      next();
      return;
    }

    throw ApiError.forbidden('Invalid Referer');
  } catch (err) {
    next(err);
  }
};
