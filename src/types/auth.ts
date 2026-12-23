import type { UserRole, UserStatus } from '@prisma/client';

/**
 * Authenticated user attached to req.user after authenticate middleware.
 * Role/status always come from the database, never trusted from JWT claims alone.
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

/**
 * Access token JWT payload (minimal).
 * Authorization must re-load role/status from DB on every request.
 */
export interface AccessTokenPayload {
  sub: string;
  jti: string;
  iat?: number;
  exp?: number;
}
