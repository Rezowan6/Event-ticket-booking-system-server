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

    const allowed = env.FRONTEND_URL.replace(/\/$/, '');

    if (origin) {
      if (origin.replace(/\/$/, '') !== allowed) {
        throw ApiError.forbidden('Invalid Origin');
      }
      next();
      return;
    }

    if (referer && referer.startsWith(allowed)) {
      next();
      return;
    }

    throw ApiError.forbidden('Invalid Referer');
  } catch (err) {
    next(err);
  }
};
