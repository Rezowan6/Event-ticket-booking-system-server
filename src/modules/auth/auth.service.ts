import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { User } from '@prisma/client';
import { env } from '../../configs/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { signAccessToken } from '../../utils/jwt.util.js';
import { hashPassword, comparePassword } from '../../utils/password.util.js';
import { generateRefreshToken, hashToken } from '../../utils/tokenHash.util.js';
import { parseDurationToMs } from '../../utils/duration.util.js';
import { authRepository } from './auth.repository.js';
import type { PublicUser, RegisterInput, LoginInput } from './auth.interface.js';

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function refreshExpiryDate(): Date {
  const ms = parseDurationToMs(env.REFRESH_TOKEN_EXPIRES_IN);
  return new Date(Date.now() + ms);
}

function refreshCookieMaxAgeMs(): number {
  return parseDurationToMs(env.REFRESH_TOKEN_EXPIRES_IN);
}

export class AuthService {
  async register(input: RegisterInput): Promise<PublicUser> {
    const passwordHash = await hashPassword(input.password);

    try {
      const user = await authRepository.createUser({
        name: input.name,
        email: input.email,
        passwordHash,
      });
      return toPublicUser(user);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw ApiError.conflict('Email is already registered');
      }
      throw err;
    }
  }

  async login(input: LoginInput): Promise<{
    accessToken: string;
    refreshTokenRaw: string;
    refreshCookieMaxAgeMs: number;
  }> {
    const user = await authRepository.findByEmail(input.email);

    if (!user || !user.passwordHash) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    const passwordOk = await comparePassword(input.password, user.passwordHash);
    if (!passwordOk) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    if (user.status === 'BLOCKED') {
      throw ApiError.unauthorized('Account is blocked');
    }

    const { token: accessToken } = signAccessToken(user.id);
    const refreshTokenRaw = generateRefreshToken();
    const tokenHash = hashToken(refreshTokenRaw);
    const familyId = randomUUID();

    await authRepository.createRefreshToken({
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt: refreshExpiryDate(),
    });

    return {
      accessToken,
      refreshTokenRaw,
      refreshCookieMaxAgeMs: refreshCookieMaxAgeMs(),
    };
  }

  async refresh(rawRefreshToken: string | undefined): Promise<{
    accessToken: string;
    refreshTokenRaw: string;
    refreshCookieMaxAgeMs: number;
  }> {
    if (!rawRefreshToken) {
      throw ApiError.unauthorized('Refresh token required');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await authRepository.findRefreshTokenByHash(tokenHash);

    if (!stored) {
      throw ApiError.unauthorized('Invalid refresh token');
    }

    // Reuse detection: already rotated token used again → revoke family
    if (stored.revokedAt || stored.replacedByTokenHash) {
      await authRepository.revokeRefreshTokenFamily(stored.familyId);
      throw ApiError.unauthorized('Refresh token reuse detected');
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      await authRepository.revokeRefreshTokenByHash(tokenHash);
      throw ApiError.unauthorized('Refresh token expired');
    }

    if (stored.user.status === 'BLOCKED') {
      await authRepository.revokeRefreshTokenFamily(stored.familyId);
      throw ApiError.unauthorized('Account is blocked');
    }

    const newRaw = generateRefreshToken();
    const newHash = hashToken(newRaw);

    await authRepository.rotateRefreshToken({
      oldTokenId: stored.id,
      oldTokenHash: tokenHash,
      newTokenHash: newHash,
      userId: stored.userId,
      familyId: stored.familyId,
      expiresAt: refreshExpiryDate(),
    });

    const { token: accessToken } = signAccessToken(stored.userId);

    return {
      accessToken,
      refreshTokenRaw: newRaw,
      refreshCookieMaxAgeMs: refreshCookieMaxAgeMs(),
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await authRepository.findRefreshTokenByHash(tokenHash);

    if (stored) {
      await authRepository.revokeRefreshTokenFamily(stored.familyId);
    }
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw ApiError.unauthorized('User not found');
    }
    if (user.status === 'BLOCKED') {
      throw ApiError.unauthorized('Account is blocked');
    }
    return toPublicUser(user);
  }
}

export const authService = new AuthService();
