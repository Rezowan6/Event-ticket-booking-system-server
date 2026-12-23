import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  repository: {
    createUser: vi.fn(),
    createRefreshToken: vi.fn(),
    findByEmail: vi.fn(),
    findRefreshTokenByHash: vi.fn(),
    revokeRefreshTokenFamily: vi.fn(),
    revokeRefreshTokenByHash: vi.fn(),
    rotateRefreshToken: vi.fn(),
    updatePasswordHash: vi.fn(),
    resolveGoogleAccount: vi.fn(),
    findById: vi.fn(),
  },
  hashPassword: vi.fn(),
  comparePassword: vi.fn(),
  needsPasswordRehash: vi.fn(),
  signAccessToken: vi.fn(),
  generateRefreshToken: vi.fn(),
  hashToken: vi.fn(),
  googleVerify: vi.fn(),
}));

vi.mock('../src/configs/env.js', () => ({
  env: { REFRESH_TOKEN_EXPIRES_IN: '7d' },
}));
vi.mock('../src/modules/auth/auth.repository.js', () => ({
  authRepository: mocks.repository,
}));
vi.mock('../src/modules/auth/googleIdToken.service.js', () => ({
  googleIdTokenService: { verify: mocks.googleVerify },
}));
vi.mock('../src/utils/password.util.js', () => ({
  hashPassword: mocks.hashPassword,
  comparePassword: mocks.comparePassword,
  needsPasswordRehash: mocks.needsPasswordRehash,
}));
vi.mock('../src/utils/jwt.util.js', () => ({
  signAccessToken: mocks.signAccessToken,
}));
vi.mock('../src/utils/tokenHash.util.js', () => ({
  generateRefreshToken: mocks.generateRefreshToken,
  hashToken: mocks.hashToken,
}));

import { authService } from '../src/modules/auth/auth.service.js';

const activeUser = {
  id: 'user-1',
  name: 'Test User',
  email: 'test@example.com',
  passwordHash: 's256$existing-hash',
  role: 'ATTENDEE',
  status: 'ACTIVE',
  emailVerifiedAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
};

const refreshRecord = {
  id: 'refresh-1',
  tokenHash: 'old-hash',
  familyId: 'family-1',
  userId: activeUser.id,
  revokedAt: null,
  replacedByTokenHash: null,
  expiresAt: new Date('2027-01-01T00:00:00.000Z'),
  user: {
    id: activeUser.id,
    name: activeUser.name,
    email: activeUser.email,
    role: activeUser.role,
    status: 'ACTIVE',
  },
};

describe('AuthService security and session lifecycle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.hashPassword.mockResolvedValue('s256$new-hash');
    mocks.comparePassword.mockResolvedValue(true);
    mocks.needsPasswordRehash.mockReturnValue(false);
    mocks.signAccessToken.mockReturnValue({ token: 'signed-access-token', jti: 'jti-1' });
    mocks.generateRefreshToken.mockReturnValue('opaque-refresh-token');
    mocks.hashToken.mockImplementation((rawToken: string) =>
      rawToken === 'old-refresh-token' ? 'old-hash' : 'hashed-refresh-token',
    );
    mocks.repository.createRefreshToken.mockResolvedValue({});
    mocks.repository.updatePasswordHash.mockResolvedValue(true);
    mocks.repository.revokeRefreshTokenFamily.mockResolvedValue({ count: 1 });
    mocks.repository.revokeRefreshTokenByHash.mockResolvedValue({ count: 1 });
    mocks.repository.rotateRefreshToken.mockResolvedValue(true);
    mocks.googleVerify.mockResolvedValue({
      providerAccountId: 'google-subject-1',
      email: 'test@gmail.com',
      name: 'Google User',
      emailIsAuthoritative: true,
    });
    mocks.repository.resolveGoogleAccount.mockResolvedValue(activeUser);
    mocks.repository.findById.mockResolvedValue(activeUser);
  });

  it('registers an attendee without accepting a client-supplied role', async () => {
    mocks.repository.createUser.mockResolvedValue(activeUser);

    const result = await authService.register({
      name: 'Test User',
      email: 'test@example.com',
      password: 'a-strong-password',
    });

    expect(mocks.hashPassword).toHaveBeenCalledWith('a-strong-password');
    expect(mocks.repository.createUser).toHaveBeenCalledWith({
      name: 'Test User',
      email: 'test@example.com',
      passwordHash: 's256$new-hash',
    });
    expect(result).toMatchObject({ id: 'user-1', role: 'ATTENDEE' });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('uses the same generic credential error for a blocked account', async () => {
    mocks.repository.findByEmail.mockResolvedValue({ ...activeUser, status: 'BLOCKED' });

    await expect(
      authService.login({ email: activeUser.email, password: 'correct-password' }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid email or password',
    });
    expect(mocks.repository.createRefreshToken).not.toHaveBeenCalled();
  });

  it('does not create a session for an incorrect password', async () => {
    mocks.repository.findByEmail.mockResolvedValue(activeUser);
    mocks.comparePassword.mockResolvedValue(false);

    await expect(
      authService.login({ email: activeUser.email, password: 'wrong-password' }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.repository.createRefreshToken).not.toHaveBeenCalled();
  });

  it('upgrades a legacy bcrypt hash after successful authentication', async () => {
    mocks.repository.findByEmail.mockResolvedValue({
      ...activeUser,
      passwordHash: '$2b$12$legacy-bcrypt-hash',
    });
    mocks.needsPasswordRehash.mockReturnValue(true);

    const result = await authService.login({
      email: activeUser.email,
      password: 'legacy-password',
    });

    expect(mocks.hashPassword).toHaveBeenCalledWith('legacy-password');
    expect(mocks.repository.updatePasswordHash).toHaveBeenCalledWith(
      activeUser.id,
      '$2b$12$legacy-bcrypt-hash',
      's256$new-hash',
    );
    expect(result.accessToken).toBe('signed-access-token');
  });

  it('rejects a refresh token when another concurrent request already rotated it', async () => {
    mocks.repository.findRefreshTokenByHash.mockResolvedValue(refreshRecord);
    mocks.repository.rotateRefreshToken.mockResolvedValue(false);

    await expect(authService.refresh('old-refresh-token')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Refresh token reuse detected',
    });

    expect(mocks.repository.rotateRefreshToken).toHaveBeenCalledWith(
      expect.objectContaining({
        oldTokenId: 'refresh-1',
        oldTokenHash: 'old-hash',
        familyId: 'family-1',
        now: expect.any(Date),
      }),
    );
    expect(mocks.repository.revokeRefreshTokenFamily).toHaveBeenCalledWith('family-1');
  });

  it('rotates a valid refresh token and returns only the raw successor for the cookie', async () => {
    mocks.repository.findRefreshTokenByHash.mockResolvedValue(refreshRecord);

    const result = await authService.refresh('old-refresh-token');

    expect(mocks.repository.rotateRefreshToken).toHaveBeenCalledOnce();
    expect(result).toEqual({
      accessToken: 'signed-access-token',
      refreshTokenRaw: 'opaque-refresh-token',
      refreshCookieMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    });
  });

  it('revokes the token family when a previously rotated token is reused', async () => {
    mocks.repository.findRefreshTokenByHash.mockResolvedValue({
      ...refreshRecord,
      revokedAt: new Date(),
      replacedByTokenHash: 'new-hash',
    });

    await expect(authService.refresh('old-refresh-token')).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(mocks.repository.revokeRefreshTokenFamily).toHaveBeenCalledWith('family-1');
    expect(mocks.repository.rotateRefreshToken).not.toHaveBeenCalled();
  });

  it('rejects refresh tokens whose expiry is equal to the current time', async () => {
    const expiresAt = new Date('2026-12-23T12:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(expiresAt);
    mocks.repository.findRefreshTokenByHash.mockResolvedValue({
      ...refreshRecord,
      expiresAt,
    });

    try {
      await expect(authService.refresh('old-refresh-token')).rejects.toMatchObject({
        statusCode: 401,
        message: 'Refresh token expired',
      });
      expect(mocks.repository.revokeRefreshTokenByHash).toHaveBeenCalledWith('old-hash');
      expect(mocks.repository.rotateRefreshToken).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('revokes a refresh-token family on logout', async () => {
    mocks.repository.findRefreshTokenByHash.mockResolvedValue(refreshRecord);

    await authService.logout('old-refresh-token');

    expect(mocks.repository.revokeRefreshTokenFamily).toHaveBeenCalledWith('family-1');
  });

  it('requires login before linking a non-authoritative Google email to an existing user', async () => {
    mocks.googleVerify.mockResolvedValue({
      providerAccountId: 'google-subject-2',
      email: 'test@example.com',
      name: 'Google User',
      emailIsAuthoritative: false,
    });
    mocks.repository.resolveGoogleAccount.mockResolvedValue(null);

    await expect(authService.googleLogin({ idToken: 'google-id-token' })).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(mocks.repository.createRefreshToken).not.toHaveBeenCalled();
  });

  it('rejects blocked users returned from Google account resolution', async () => {
    mocks.repository.resolveGoogleAccount.mockResolvedValue({
      ...activeUser,
      status: 'BLOCKED',
    });

    await expect(authService.googleLogin({ idToken: 'google-id-token' })).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(mocks.repository.createRefreshToken).not.toHaveBeenCalled();
  });

  it('rejects a blocked or missing user from the current-user lookup', async () => {
    mocks.repository.findById.mockResolvedValue(null);

    await expect(authService.me('missing-user')).rejects.toMatchObject({ statusCode: 401 });

    mocks.repository.findById.mockResolvedValue({ ...activeUser, status: 'BLOCKED' });
    await expect(authService.me(activeUser.id)).rejects.toMatchObject({ statusCode: 401 });
  });
});
