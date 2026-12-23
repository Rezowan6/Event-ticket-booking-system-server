import type { UserRole, UserStatus } from '@prisma/client';

export interface UpdateMyProfileInput {
  name: string;
}

export interface AdminUserListQuery {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  sortBy: 'createdAt' | 'updatedAt' | 'name' | 'email' | 'role' | 'status';
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface UpdateUserRoleInput {
  role: UserRole;
}

export interface UpdateUserStatusInput {
  status: UserStatus;
}

export interface AdminUserMutationContext {
  actorId: string;
  ipAddress?: string;
}

export interface AdminUserListResult<T> {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}
