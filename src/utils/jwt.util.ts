import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../configs/env.js';
import type { AccessTokenPayload } from '../types/auth.js';
import { ApiError } from './ApiError.js';

export function signAccessToken(userId: string): { token: string; jti: string } {
  const jti = randomUUID();
  const token = jwt.sign(
    { sub: userId, jti } satisfies Omit<AccessTokenPayload, 'iat' | 'exp'>,
    env.ACCESS_TOKEN_SECRET,
    {
      expiresIn: env.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );
  return { token, jti };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.ACCESS_TOKEN_SECRET);
    if (typeof decoded !== 'object' || decoded === null) {
      throw ApiError.unauthorized('Invalid access token');
    }

    const sub = (decoded as jwt.JwtPayload).sub;
    const jti = (decoded as jwt.JwtPayload).jti;

    if (typeof sub !== 'string' || !sub || typeof jti !== 'string' || !jti) {
      throw ApiError.unauthorized('Invalid access token payload');
    }

    return {
      sub,
      jti,
      iat: (decoded as jwt.JwtPayload).iat,
      exp: (decoded as jwt.JwtPayload).exp,
    };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw ApiError.unauthorized('Invalid or expired access token');
  }
}
