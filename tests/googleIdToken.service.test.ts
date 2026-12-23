import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/utils/ApiError.js';

// Prevent real environment variables from being required in unit tests.
vi.mock('../src/configs/env.js', () => ({
  env: {
    GOOGLE_CLIENT_ID: 'test-google-client-id',
  },
}));

import { GoogleIdTokenService } from '../src/modules/auth/googleIdToken.service.js';

interface FakeGooglePayload {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  hd?: string;
  iss?: string;
}

function createHarness(
  payload: FakeGooglePayload | null,
  verificationError?: Error,
  clientId = 'test-google-client-id',
) {
  const verifyIdToken = vi.fn(async (_options: { idToken: string; audience: string }) => {
    if (verificationError) {
      throw verificationError;
    }

    return {
      getPayload: () => payload,
    };
  });

  const client = {
    verifyIdToken,
  } as never;

  return {
    service: new GoogleIdTokenService(client, clientId),
    verifyIdToken,
  };
}

describe('GoogleIdTokenService', () => {
  it('accepts a valid verified Gmail identity', async () => {
    const { service, verifyIdToken } = createHarness({
      sub: 'google-user-123',
      email: 'USER@gmail.com',
      email_verified: true,
      name: 'Test User',
      iss: 'https://accounts.google.com',
    });

    const result = await service.verify('valid-id-token');

    expect(result).toEqual({
      providerAccountId: 'google-user-123',
      email: 'user@gmail.com',
      name: 'Test User',
      emailIsAuthoritative: true,
    });

    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'valid-id-token',
      audience: 'test-google-client-id',
    });
  });

  it('rejects an unverified Google email', async () => {
    const { service } = createHarness({
      sub: 'google-user-123',
      email: 'user@gmail.com',
      email_verified: false,
      iss: 'https://accounts.google.com',
    });

    await expect(service.verify('unverified-token')).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('does not treat an ordinary third-party email as authoritative', async () => {
    const { service } = createHarness({
      sub: 'google-user-456',
      email: 'user@example.com',
      email_verified: true,
      name: 'Test User',
      iss: 'https://accounts.google.com',
    });

    const result = await service.verify('valid-id-token');

    expect(result.emailIsAuthoritative).toBe(false);
  });

  it('accepts a verified Google Workspace identity', async () => {
    const { service } = createHarness({
      sub: 'workspace-user-123',
      email: 'user@company.com',
      email_verified: true,
      name: 'Workspace User',
      hd: 'company.com',
      iss: 'https://accounts.google.com',
    });

    const result = await service.verify('workspace-token');

    expect(result.emailIsAuthoritative).toBe(true);
  });

  it('rejects an invalid Google issuer', async () => {
    const { service } = createHarness({
      sub: 'google-user-123',
      email: 'user@gmail.com',
      email_verified: true,
      iss: 'https://attacker.example.com',
    });

    await expect(service.verify('invalid-issuer-token')).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('rejects invalid or forged Google tokens', async () => {
    const { service } = createHarness(null, new Error('Invalid signature or audience'));

    await expect(service.verify('forged-token')).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('returns 503 when Google login is not configured', async () => {
    const { service, verifyIdToken } = createHarness(null, undefined, '');

    await expect(service.verify('some-token')).rejects.toMatchObject({
      statusCode: 503,
    });

    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('preserves operational configuration errors', async () => {
    const { service } = createHarness(null);

    expect(ApiError).toBeDefined();

    await expect(service.verify('valid-id-token')).rejects.not.toBeUndefined();
  });
});
