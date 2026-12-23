import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../configs/env.js';
import type { AccessTokenPayload } from '../types/auth.js';
import { ApiError } from './ApiError.js';

const ACCESS_TOKEN_ISSUER = 'event-ticket-booking-system';
const ACCESS_TOKEN_AUDIENCE = 'event-ticket-booking-api';
const ACCESS_TOKEN_ALGORITHM: jwt.Algorithm = 'HS256';

export function signAccessToken(userId: string): { token: string; jti: string } {
  const jti = randomUUID();
  const token = jwt.sign(
    { sub: userId, jti } satisfies Omit<AccessTokenPayload, 'iat' | 'exp'>,
    env.ACCESS_TOKEN_SECRET,
    {
      algorithm: ACCESS_TOKEN_ALGORITHM,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      expiresIn: env.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );
  return { token, jti };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.ACCESS_TOKEN_SECRET, {
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
    });
    if (typeof decoded !== 'object' || decoded === null) {
      throw ApiError.unauthorized('Invalid access token');
    }

    const payload = decoded as jwt.JwtPayload;
    const sub = payload.sub;
    const jti = payload.jti;
    const issuedAt = payload.iat;
    const expiresAt = payload.exp;

    if (
      typeof sub !== 'string' ||
      !sub ||
      typeof jti !== 'string' ||
      !jti ||
      !Number.isSafeInteger(issuedAt) ||
      !Number.isSafeInteger(expiresAt) ||
      (expiresAt as number) <= (issuedAt as number)
    ) {
      throw ApiError.unauthorized('Invalid access token payload');
    }

    return {
      sub,
      jti,
      iat: issuedAt as number,
      exp: expiresAt as number,
    };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw ApiError.unauthorized('Invalid or expired access token');
  }
}
