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

  async resolveGoogleAccount(data: GoogleIdentity): Promise<User | null> {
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
        const existingUser = user !== null;

        // 3. Create a Google user when the email is not already registered.
        if (!user) {
          user = await tx.user.create({
            data: {
              name: data.name,
              email: data.email,
              role: 'ATTENDEE',
              status: 'ACTIVE',
              emailVerifiedAt: data.emailIsAuthoritative ? new Date() : null,
            },
          });
        }

        // Never link or authenticate a blocked account.
        if (user.status === 'BLOCKED') {
          return user;
        }

        // A verified but non-authoritative third-party email must not
        // silently link to an existing password account. A previously
        // linked provider identity was handled above and can still sign in.
        if (existingUser && !data.emailIsAuthoritative) {
          return null;
        }

        // An authoritative Google email can verify the matched account
        // without changing its password, role, or account status.
        if (data.emailIsAuthoritative && !user.emailVerifiedAt) {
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

  async updatePasswordHash(
    userId: string,
    currentPasswordHash: string,
    nextPasswordHash: string,
  ): Promise<boolean> {
    const updated = await prisma.user.updateMany({
      where: {
        id: userId,
        passwordHash: currentPasswordHash,
      },
      data: {
        passwordHash: nextPasswordHash,
      },
    });

    return updated.count === 1;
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
    now: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await prisma.$transaction(
          async (tx) => {
            // Compare-and-set prevents two concurrent refresh requests from
            // rotating the same token and creating multiple active descendants.
            const claimed = await tx.refreshToken.updateMany({
              where: {
                id: params.oldTokenId,
                tokenHash: params.oldTokenHash,
                userId: params.userId,
                familyId: params.familyId,
                revokedAt: null,
                replacedByTokenHash: null,
                expiresAt: { gt: params.now },
                user: { is: { status: 'ACTIVE' } },
              },
              data: {
                revokedAt: params.now,
                replacedByTokenHash: params.newTokenHash,
              },
            });

            if (claimed.count !== 1) {
              return false;
            }

            await tx.refreshToken.create({
              data: {
                userId: params.userId,
                tokenHash: params.newTokenHash,
                familyId: params.familyId,
                expiresAt: params.expiresAt,
              },
            });

            return true;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5_000,
            timeout: 10_000,
          },
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034' &&
          attempt === 0
        ) {
          // A concurrent rotation may have committed. Retry against the new
          // row state so the old token is observed as already consumed.
          continue;
        }

        throw error;
      }
    }

    throw new Error('Refresh token rotation retry exhausted');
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
