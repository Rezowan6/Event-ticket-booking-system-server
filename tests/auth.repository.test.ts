import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  userFindUnique: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  userUpdateMany: vi.fn(),
  oauthFindUnique: vi.fn(),
  oauthCreate: vi.fn(),
  oauthTopLevelFindUnique: vi.fn(),
  refreshUpdateMany: vi.fn(),
  refreshCreate: vi.fn(),
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    $transaction: mocks.transaction,
    user: {
      findUnique: mocks.userFindUnique,
      create: mocks.userCreate,
      update: mocks.userUpdate,
      updateMany: mocks.userUpdateMany,
    },
    oAuthAccount: {
      findUnique: mocks.oauthTopLevelFindUnique,
    },
  },
}));

import { authRepository } from '../src/modules/auth/auth.repository.js';

const now = new Date('2026-12-23T12:00:00.000Z');
const existingUser = {
  id: 'user-1',
  name: 'Existing User',
  email: 'existing@example.com',
  passwordHash: 'legacy-hash',
  role: 'ATTENDEE',
  status: 'ACTIVE',
  emailVerifiedAt: null,
  createdAt: now,
  updatedAt: now,
};

function configureTransaction() {
  mocks.transaction.mockImplementation((callback) =>
    callback({
      user: {
        findUnique: mocks.userFindUnique,
        create: mocks.userCreate,
        update: mocks.userUpdate,
        updateMany: mocks.userUpdateMany,
      },
      oAuthAccount: {
        findUnique: mocks.oauthFindUnique,
        create: mocks.oauthCreate,
      },
      refreshToken: {
        updateMany: mocks.refreshUpdateMany,
        create: mocks.refreshCreate,
      },
    }),
  );
}

describe('AuthRepository account linking and refresh token concurrency', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    configureTransaction();
    mocks.oauthFindUnique.mockResolvedValue(null);
    mocks.oauthCreate.mockResolvedValue({});
    mocks.userFindUnique.mockResolvedValue(existingUser);
    mocks.userCreate.mockResolvedValue(existingUser);
    mocks.userUpdate.mockResolvedValue({ ...existingUser, emailVerifiedAt: now });
    mocks.refreshUpdateMany.mockResolvedValue({ count: 1 });
    mocks.refreshCreate.mockResolvedValue({});
    mocks.userUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('does not link an existing password account using a non-authoritative email', async () => {
    const result = await authRepository.resolveGoogleAccount({
      providerAccountId: 'google-subject-1',
      email: existingUser.email,
      name: 'Google User',
      emailIsAuthoritative: false,
    });

    expect(result).toBeNull();
    expect(mocks.oauthCreate).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it('links an existing account only when the Google email is authoritative', async () => {
    const result = await authRepository.resolveGoogleAccount({
      providerAccountId: 'google-subject-2',
      email: existingUser.email,
      name: 'Google User',
      emailIsAuthoritative: true,
    });

    expect(result).toMatchObject({ id: existingUser.id });
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { id: existingUser.id },
      data: { emailVerifiedAt: expect.any(Date) },
    });
    expect(mocks.oauthCreate).toHaveBeenCalledWith({
      data: {
        userId: existingUser.id,
        provider: 'google',
        providerAccountId: 'google-subject-2',
      },
    });
  });

  it('allows an already-linked Google identity to sign in without relinking by email', async () => {
    mocks.oauthFindUnique.mockResolvedValue({ user: existingUser });

    const result = await authRepository.resolveGoogleAccount({
      providerAccountId: 'google-subject-1',
      email: existingUser.email,
      name: 'Google User',
      emailIsAuthoritative: false,
    });

    expect(result).toBe(existingUser);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
    expect(mocks.oauthCreate).not.toHaveBeenCalled();
  });

  it('creates a new attendee account for a verified Google identity without escalating role', async () => {
    const newUser = { ...existingUser, id: 'new-user', email: 'new@provider.example' };
    mocks.userFindUnique.mockResolvedValue(null);
    mocks.userCreate.mockResolvedValue(newUser);

    const result = await authRepository.resolveGoogleAccount({
      providerAccountId: 'google-new-subject',
      email: newUser.email,
      name: 'New Google User',
      emailIsAuthoritative: false,
    });

    expect(result).toBe(newUser);
    expect(mocks.userCreate).toHaveBeenCalledWith({
      data: {
        name: 'New Google User',
        email: newUser.email,
        role: 'ATTENDEE',
        status: 'ACTIVE',
        emailVerifiedAt: expect.any(Date),
      },
    });
    expect(mocks.oauthCreate).toHaveBeenCalled();
  });

  it('uses compare-and-set to rotate a refresh token exactly once', async () => {
    const result = await authRepository.rotateRefreshToken({
      oldTokenId: 'refresh-old',
      oldTokenHash: 'old-hash',
      newTokenHash: 'new-hash',
      userId: 'user-1',
      familyId: 'family-1',
      now,
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
    });

    expect(result).toBe(true);
    expect(mocks.refreshUpdateMany).toHaveBeenCalledWith({
      where: {
        id: 'refresh-old',
        tokenHash: 'old-hash',
        userId: 'user-1',
        familyId: 'family-1',
        revokedAt: null,
        replacedByTokenHash: null,
        expiresAt: { gt: now },
        user: { is: { status: 'ACTIVE' } },
      },
      data: {
        revokedAt: now,
        replacedByTokenHash: 'new-hash',
      },
    });
    expect(mocks.refreshCreate).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        tokenHash: 'new-hash',
        familyId: 'family-1',
        expiresAt: expect.any(Date),
      },
    });
  });

  it('does not create a descendant when the refresh-token claim was lost', async () => {
    mocks.refreshUpdateMany.mockResolvedValue({ count: 0 });

    const result = await authRepository.rotateRefreshToken({
      oldTokenId: 'refresh-old',
      oldTokenHash: 'old-hash',
      newTokenHash: 'new-hash',
      userId: 'user-1',
      familyId: 'family-1',
      now,
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
    });

    expect(result).toBe(false);
    expect(mocks.refreshCreate).not.toHaveBeenCalled();
  });

  it('updates only the password hash value it previously read', async () => {
    mocks.userUpdateMany.mockResolvedValue({ count: 0 });

    await expect(
      authRepository.updatePasswordHash('user-1', 'old-hash', 'new-hash'),
    ).resolves.toBe(false);

    expect(mocks.userUpdateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', passwordHash: 'old-hash' },
      data: { passwordHash: 'new-hash' },
    });
  });
});
