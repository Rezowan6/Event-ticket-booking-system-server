import { ApiError } from '../../utils/ApiError.js';
import { userRepository } from './user.repository.js';
import type {
  AdminUserListQuery,
  UpdateMyProfileInput,
  UpdateUserRoleInput,
  UpdateUserStatusInput,
} from './user.interface.js';

export class UserService {
  async getMyProfile(userId: string) {
    const user = await userRepository.findPublicById(userId);

    if (!user) {
      throw ApiError.notFound('User not found');
    }

    return user;
  }

  async updateMyProfile(userId: string, input: UpdateMyProfileInput) {
    const existing = await userRepository.findPublicById(userId);

    if (!existing) {
      throw ApiError.notFound('User not found');
    }

    return userRepository.updateOwnProfile(userId, input.name);
  }

  listUsers(query: AdminUserListQuery) {
    return userRepository.listUsers(query);
  }

  async changeUserRole(
    actorId: string,
    targetUserId: string,
    input: UpdateUserRoleInput,
    ipAddress?: string,
  ) {
    if (actorId === targetUserId) {
      throw ApiError.conflict('You cannot change your own role');
    }

    const result = await userRepository.changeUserRole(targetUserId, input.role, {
      actorId,
      ipAddress,
    });

    if (result.kind === 'NOT_FOUND') {
      throw ApiError.notFound('User not found');
    }

    if (result.kind === 'LAST_ACTIVE_ADMIN') {
      throw ApiError.conflict('The last active Admin cannot be demoted');
    }

    return result.user;
  }

  async changeUserStatus(
    actorId: string,
    targetUserId: string,
    input: UpdateUserStatusInput,
    ipAddress?: string,
  ) {
    if (actorId === targetUserId) {
      throw ApiError.conflict('You cannot change your own account status');
    }

    const result = await userRepository.changeUserStatus(targetUserId, input.status, {
      actorId,
      ipAddress,
    });

    if (result.kind === 'NOT_FOUND') {
      throw ApiError.notFound('User not found');
    }

    if (result.kind === 'LAST_ACTIVE_ADMIN') {
      throw ApiError.conflict('The last active Admin cannot be blocked');
    }

    return result.user;
  }
}

export const userService = new UserService();
