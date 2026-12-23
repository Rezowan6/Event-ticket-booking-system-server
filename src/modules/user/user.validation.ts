import { UserRole, UserStatus } from '@prisma/client';
import { z } from 'zod';

export const updateMyProfileBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(120, 'Name must be at most 120 characters'),
  })
  .strict();

export const adminUserListQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),

    role: z.nativeEnum(UserRole).optional(),

    status: z.nativeEnum(UserStatus).optional(),

    sortBy: z
      .enum(['createdAt', 'updatedAt', 'name', 'email', 'role', 'status'])
      .default('createdAt'),

    sortOrder: z.enum(['asc', 'desc']).default('desc'),

    page: z.coerce.number().int().min(1).default(1),

    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export const updateUserRoleBodySchema = z
  .object({
    role: z.nativeEnum(UserRole),
  })
  .strict();

export const updateUserStatusBodySchema = z
  .object({
    status: z.nativeEnum(UserStatus),
  })
  .strict();

export const userIdParamsSchema = z
  .object({
    userId: z.string().uuid('Invalid user ID'),
  })
  .strict();

export type UpdateMyProfileBody = z.infer<typeof updateMyProfileBodySchema>;
export type AdminUserListQueryParams = z.infer<typeof adminUserListQuerySchema>;
export type UpdateUserRoleBody = z.infer<typeof updateUserRoleBodySchema>;
export type UpdateUserStatusBody = z.infer<typeof updateUserStatusBodySchema>;
export type UserIdParams = z.infer<typeof userIdParamsSchema>;
