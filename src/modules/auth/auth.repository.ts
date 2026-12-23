import { Prisma } from '@prisma/client';
import type { User } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { GoogleIdentity } from './googleIdToken.service.js';

export class AuthRepository {
  findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async resolveGoogleAccount(data: GoogleIdentity): Promise<User> {
    const provider = 'google';

    const accountWhere = {
      provider_providerAccountId: {
        provider,
        providerAccountId: data.providerAccountId,
      },
    };

    const resolve = () =>
      prisma.$transaction(async (tx) => {
        // 1. Previously linked Google identity.
        const linkedAccount = await tx.oAuthAccount.findUnique({
          where: accountWhere,
          include: {
            user: true,
          },
        });

        if (linkedAccount) {
          return linkedAccount.user;
        }

        // 2. Look for an existing email/password account.
        let user = await tx.user.findUnique({
          where: {
            email: data.email,
          },
        });

        // 3. Create a new Google user when necessary.
        if (!user) {
          user = await tx.user.create({
            data: {
              name: data.name,
              email: data.email,
              role: 'ATTENDEE',
              status: 'ACTIVE',
              emailVerifiedAt: new Date(),
            },
          });
        }

        // Never link or authenticate a blocked account.
        if (user.status === 'BLOCKED') {
          return user;
        }

        // A verified Google email also verifies the matched
        // account's email without changing its password or role.
        if (!user.emailVerifiedAt) {
          user = await tx.user.update({
            where: {
              id: user.id,
            },
            data: {
              emailVerifiedAt: new Date(),
            },
          });
        }

        // 4. Link Google identity to the existing/new user.
        await tx.oAuthAccount.create({
          data: {
            userId: user.id,
            provider,
            providerAccountId: data.providerAccountId,
          },
        });

        return user;
      });

    try {
      return await resolve();
    } catch (error) {
      // Concurrent first-time Google logins can hit the
      // unique email/provider constraints.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error;
      }

      // Another request may already have linked this identity.
      const existingAccount = await prisma.oAuthAccount.findUnique({
        where: accountWhere,
        include: {
          user: true,
        },
      });

      if (existingAccount) {
        return existingAccount.user;
      }

      // Retry once: another transaction may have created the
      // User with the same verified email.
      return resolve();
    }
  }

  createUser(data: { name: string; email: string; passwordHash: string }): Promise<User> {
    return prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: 'ATTENDEE',
        status: 'ACTIVE',
      },
    });
  }

  createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
  }) {
    return prisma.refreshToken.create({
      data: {
        userId: data.userId,
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
      },
    });
  }

  findRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            status: true,
          },
        },
      },
    });
  }

  async rotateRefreshToken(params: {
    oldTokenId: string;
    oldTokenHash: string;
    newTokenHash: string;
    userId: string;
    familyId: string;
    expiresAt: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.refreshToken.update({
        where: { id: params.oldTokenId },
        data: {
          revokedAt: new Date(),
          replacedByTokenHash: params.newTokenHash,
        },
      });

      return tx.refreshToken.create({
        data: {
          userId: params.userId,
          tokenHash: params.newTokenHash,
          familyId: params.familyId,
          expiresAt: params.expiresAt,
        },
      });
    });
  }

  revokeRefreshTokenFamily(familyId: string) {
    return prisma.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  revokeRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

export const authRepository = new AuthRepository();
