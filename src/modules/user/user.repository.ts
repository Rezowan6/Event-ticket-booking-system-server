import { Prisma, type UserRole, type UserStatus } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { createPaginationMeta, getPaginationOffset } from '../../utils/pagination.util.js';
import type { AdminUserListQuery, AdminUserMutationContext } from './user.interface.js';

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{
  select: typeof publicUserSelect;
}>;

type MutationResult =
  { kind: 'NOT_FOUND' } | { kind: 'LAST_ACTIVE_ADMIN' } | { kind: 'UPDATED'; user: SafeUser };

export class UserRepository {
  findPublicById(id: string): Promise<SafeUser | null> {
    return prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  updateOwnProfile(id: string, name: string): Promise<SafeUser> {
    return prisma.user.update({
      where: { id },
      data: { name },
      select: publicUserSelect,
    });
  }

  async listUsers(query: AdminUserListQuery) {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };

    const skip = getPaginationOffset(query.page, query.pageSize);

    const [users, totalItems] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: publicUserSelect,
        orderBy: [orderBy, { id: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    return {
      data: users,
      meta: createPaginationMeta(query.page, query.pageSize, totalItems),
    };
  }

  private async runSerializableMutation(
    operation: (tx: Prisma.TransactionClient) => Promise<MutationResult>,
  ): Promise<MutationResult> {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      // PostgreSQL serialization conflict: retry once.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        return prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 10_000,
        });
      }

      throw error;
    }
  }

  async changeUserRole(
    targetUserId: string,
    role: UserRole,
    context: AdminUserMutationContext,
  ): Promise<MutationResult> {
    return this.runSerializableMutation(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
      });

      if (!target) {
        return { kind: 'NOT_FOUND' };
      }

      if (target.role === role) {
        return {
          kind: 'UPDATED',
          user: await tx.user.findUniqueOrThrow({
            where: { id: targetUserId },
            select: publicUserSelect,
          }),
        };
      }

      if (target.role === 'ADMIN' && target.status === 'ACTIVE' && role !== 'ADMIN') {
        const activeAdminCount = await tx.user.count({
          where: {
            role: 'ADMIN',
            status: 'ACTIVE',
          },
        });

        if (activeAdminCount <= 1) {
          return { kind: 'LAST_ACTIVE_ADMIN' };
        }
      }

      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: { role },
        select: publicUserSelect,
      });

      await tx.auditLog.create({
        data: {
          actorId: context.actorId,
          action: 'USER_ROLE_CHANGED',
          entityType: 'USER',
          entityId: targetUserId,
          ipAddress: context.ipAddress,
          metadata: {
            previousRole: target.role,
            newRole: role,
          },
        },
      });

      return { kind: 'UPDATED', user: updated };
    });
  }

  async changeUserStatus(
    targetUserId: string,
    status: UserStatus,
    context: AdminUserMutationContext,
  ): Promise<MutationResult> {
    return this.runSerializableMutation(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
      });

      if (!target) {
        return { kind: 'NOT_FOUND' };
      }

      if (target.status === status) {
        return {
          kind: 'UPDATED',
          user: await tx.user.findUniqueOrThrow({
            where: { id: targetUserId },
            select: publicUserSelect,
          }),
        };
      }

      if (target.role === 'ADMIN' && target.status === 'ACTIVE' && status === 'BLOCKED') {
        const activeAdminCount = await tx.user.count({
          where: {
            role: 'ADMIN',
            status: 'ACTIVE',
          },
        });

        if (activeAdminCount <= 1) {
          return { kind: 'LAST_ACTIVE_ADMIN' };
        }
      }

      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: { status },
        select: publicUserSelect,
      });

      if (status === 'BLOCKED') {
        await tx.refreshToken.updateMany({
          where: {
            userId: targetUserId,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: context.actorId,
          action: status === 'BLOCKED' ? 'USER_BLOCKED' : 'USER_UNBLOCKED',
          entityType: 'USER',
          entityId: targetUserId,
          ipAddress: context.ipAddress,
          metadata: {
            previousStatus: target.status,
            newStatus: status,
          },
        },
      });

      return { kind: 'UPDATED', user: updated };
    });
  }
}

export const userRepository = new UserRepository();
