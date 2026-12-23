import type { AuthUser } from './auth.js';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      /** Set by authenticate middleware — role/status from DB */
      user?: AuthUser;
    }
  }
}

export {};
