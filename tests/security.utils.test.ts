import { describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

const TEST_SECRET = 'phase16-access-secret-with-at-least-32-characters';

vi.mock('../src/configs/env.js', () => ({
  env: {
    ACCESS_TOKEN_SECRET: 'phase16-access-secret-with-at-least-32-characters',
    ACCESS_TOKEN_EXPIRES_IN: '1m',
  },
}));

import {
  comparePassword,
  hashPassword,
  needsPasswordRehash,
} from '../src/utils/password.util.js';
import { generateRefreshToken, hashToken } from '../src/utils/tokenHash.util.js';
import { signAccessToken, verifyAccessToken } from '../src/utils/jwt.util.js';

const ISSUER = 'event-ticket-booking-system';
const AUDIENCE = 'event-ticket-booking-api';

describe('password utilities', () => {
  it('hashes passwords and verifies only the exact password', async () => {
    const hash = await hashPassword('correct horse battery staple');

    expect(hash).toMatch(/^s256\$\$2[aby]\$/);
    expect(needsPasswordRehash(hash)).toBe(false);
    await expect(comparePassword('correct horse battery staple', hash)).resolves.toBe(true);
    await expect(comparePassword('incorrect password', hash)).resolves.toBe(false);
  });

  it('keeps differences beyond bcrypt’s 72-byte input boundary significant', async () => {
    const first = `${'x'.repeat(72)}first-tail`;
    const second = `${'x'.repeat(72)}second-tail`;
    const hash = await hashPassword(first);

    await expect(comparePassword(first, hash)).resolves.toBe(true);
    await expect(comparePassword(second, hash)).resolves.toBe(false);
  });

  it('continues to verify legacy bcrypt hashes and marks them for rehash', async () => {
    const legacyHash = await bcrypt.hash('legacy-password', 4);

    expect(needsPasswordRehash(legacyHash)).toBe(true);
    await expect(comparePassword('legacy-password', legacyHash)).resolves.toBe(true);
    await expect(comparePassword('wrong-password', legacyHash)).resolves.toBe(false);
  });
});

describe('JWT utilities', () => {
  it('signs and verifies access tokens with the expected claims', () => {
    const signed = signAccessToken('user-123');
    const payload = verifyAccessToken(signed.token);

    expect(payload.sub).toBe('user-123');
    expect(payload.jti).toBe(signed.jti);
    expect(payload.iat).toEqual(expect.any(Number));
    expect(payload.exp).toBeGreaterThan(payload.iat!);
  });

  it('rejects malformed and tampered tokens', () => {
    const signed = signAccessToken('user-123');
    const [header, payload, signature] = signed.token.split('.');
    const changedPayload = `${payload!.slice(0, -1)}${payload!.endsWith('a') ? 'b' : 'a'}`;
    const tampered = `${header}.${changedPayload}.${signature}`;

    expect(() => verifyAccessToken('not-a-jwt')).toThrow();
    expect(() => verifyAccessToken(tampered)).toThrow();
  });

  it('rejects tokens signed with an algorithm outside the allowlist', () => {
    const token = jwt.sign(
      { sub: 'user-123', jti: 'jti-123' },
      TEST_SECRET,
      {
        algorithm: 'HS384',
        issuer: ISSUER,
        audience: AUDIENCE,
        expiresIn: '1m',
      },
    );

    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects incorrect issuer and audience claims', () => {
    const wrongIssuer = jwt.sign(
      { sub: 'user-123', jti: 'jti-123' },
      TEST_SECRET,
      { algorithm: 'HS256', issuer: 'unexpected-issuer', audience: AUDIENCE, expiresIn: '1m' },
    );
    const wrongAudience = jwt.sign(
      { sub: 'user-123', jti: 'jti-123' },
      TEST_SECRET,
      { algorithm: 'HS256', issuer: ISSUER, audience: 'unexpected-audience', expiresIn: '1m' },
    );

    expect(() => verifyAccessToken(wrongIssuer)).toThrow();
    expect(() => verifyAccessToken(wrongAudience)).toThrow();
  });

  it('rejects expired tokens', () => {
    const token = jwt.sign(
      { sub: 'user-123', jti: 'jti-123' },
      TEST_SECRET,
      {
        algorithm: 'HS256',
        issuer: ISSUER,
        audience: AUDIENCE,
        expiresIn: -1,
      },
    );

    expect(() => verifyAccessToken(token)).toThrow();
  });
});

describe('opaque refresh-token helpers', () => {
  it('creates high-entropy base64url tokens and hashes them deterministically', () => {
    const first = generateRefreshToken();
    const second = generateRefreshToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(second).not.toBe(first);
    expect(hashToken(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(first)).toBe(hashToken(first));
    expect(hashToken(first)).not.toBe(hashToken(second));
  });
});
