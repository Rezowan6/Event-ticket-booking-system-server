import { createHash, randomBytes } from 'node:crypto';

/** SHA-256 hex hash — never store raw refresh tokens in the database. */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/** Cryptographically strong opaque refresh token (raw value for cookie only). */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}
