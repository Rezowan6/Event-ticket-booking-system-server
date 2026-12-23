import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  verifyAccessToken: vi.fn(),
}));

vi.mock('../src/configs/env.js', () => ({
  env: {
    NODE_ENV: 'production',
    FRONTEND_URL: 'https://frontend.example.test',
  },
}));
vi.mock('../src/database/prisma.js', () => ({
  prisma: { user: { findUnique: mocks.userFindUnique } },
}));
vi.mock('../src/utils/jwt.util.js', () => ({
  verifyAccessToken: mocks.verifyAccessToken,
}));

import { authenticate } from '../src/middlewares/authenticate.middleware.js';
import { csrfProtection } from '../src/middlewares/csrf.middleware.js';

function runCsrf(headers: Record<string, string | undefined>) {
  const request = {
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;

  return new Promise<unknown>((resolve) => {
    csrfProtection(request, {} as Response, (error?: unknown) => resolve(error ?? null));
  });
}

function runAuthentication(authorization?: string) {
  const request = {
    headers: authorization ? { authorization } : {},
  } as unknown as Request;

  return new Promise<{ error: unknown; request: Request }>((resolve) => {
    void authenticate(request, {} as Response, (error?: unknown) => {
      resolve({ error: error ?? null, request });
    });
  });
}

describe('CSRF origin validation', () => {
  it('accepts the configured origin', async () => {
    await expect(
      runCsrf({ origin: 'https://frontend.example.test' }),
    ).resolves.toBeNull();
  });

  it('accepts a referer with a path on the configured origin', async () => {
    await expect(
      runCsrf({ referer: 'https://frontend.example.test/account/settings' }),
    ).resolves.toBeNull();
  });

  it('rejects a malicious hostname that only shares the trusted prefix', async () => {
    const error = await runCsrf({
      referer: 'https://frontend.example.test.attacker.invalid/collect',
    });

    expect(error).toMatchObject({ statusCode: 403 });
  });

  it('rejects a different origin and missing browser origin metadata in production', async () => {
    await expect(runCsrf({ origin: 'https://attacker.invalid' })).resolves.toMatchObject({
      statusCode: 403,
    });
    await expect(runCsrf({})).resolves.toMatchObject({ statusCode: 403 });
  });

  it('rejects credentials embedded in an otherwise allowed URL', async () => {
    await expect(
      runCsrf({ referer: 'https://attacker@frontend.example.test/profile' }),
    ).resolves.toMatchObject({ statusCode: 403 });
  });
});

describe('authenticate middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verifyAccessToken.mockReturnValue({
      sub: 'user-1',
      jti: 'jti-1',
      iat: 1_000,
      exp: 2_000,
    });
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Database User',
      email: 'user@example.test',
      role: 'ORGANIZER',
      status: 'ACTIVE',
    });
  });

  it('uses role and status from the database rather than token claims', async () => {
    const { error, request } = await runAuthentication('Bearer valid-token');

    expect(error).toBeNull();
    expect(request.user).toMatchObject({
      id: 'user-1',
      role: 'ORGANIZER',
      status: 'ACTIVE',
    });
    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
      }),
    );
  });

  it('rejects blocked users even when their previously issued access token is valid', async () => {
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Blocked User',
      email: 'blocked@example.test',
      role: 'ATTENDEE',
      status: 'BLOCKED',
    });

    const { error } = await runAuthentication('Bearer old-valid-token');

    expect(error).toMatchObject({ statusCode: 401 });
  });

  it('rejects a missing bearer token before querying the database', async () => {
    const { error } = await runAuthentication();

    expect(error).toMatchObject({ statusCode: 401 });
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });
});
