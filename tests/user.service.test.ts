import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  findPublicById: vi.fn(),
  updateOwnProfile: vi.fn(),
  listUsers: vi.fn(),
  changeUserRole: vi.fn(),
  changeUserStatus: vi.fn(),
}));

vi.mock('../src/modules/user/user.repository.js', () => ({
  userRepository: repositoryMocks,
}));

import { userService } from '../src/modules/user/user.service.js';

describe('UserService - Phase 6', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('does not allow a user to change their own role', async () => {
    await expect(
      userService.changeUserRole('same-user-id', 'same-user-id', { role: 'ORGANIZER' }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });

    expect(repositoryMocks.changeUserRole).not.toHaveBeenCalled();
  });

  it('does not allow a user to change their own status', async () => {
    await expect(
      userService.changeUserStatus('same-user-id', 'same-user-id', { status: 'BLOCKED' }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });

    expect(repositoryMocks.changeUserStatus).not.toHaveBeenCalled();
  });

  it('prevents demoting the last active Admin', async () => {
    repositoryMocks.changeUserRole.mockResolvedValue({
      kind: 'LAST_ACTIVE_ADMIN',
    });

    await expect(
      userService.changeUserRole('admin-1', 'admin-2', { role: 'ORGANIZER' }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('prevents blocking the last active Admin', async () => {
    repositoryMocks.changeUserStatus.mockResolvedValue({
      kind: 'LAST_ACTIVE_ADMIN',
    });

    await expect(
      userService.changeUserStatus('admin-1', 'admin-2', { status: 'BLOCKED' }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('returns updated user after a valid role change', async () => {
    const updatedUser = {
      id: 'user-2',
      name: 'Test Organizer',
      email: 'organizer@example.com',
      role: 'ORGANIZER',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    repositoryMocks.changeUserRole.mockResolvedValue({
      kind: 'UPDATED',
      user: updatedUser,
    });

    const result = await userService.changeUserRole('admin-1', 'user-2', { role: 'ORGANIZER' });

    expect(result).toEqual(updatedUser);
    expect(repositoryMocks.changeUserRole).toHaveBeenCalledOnce();
  });

  it('returns updated user after a valid block action', async () => {
    const updatedUser = {
      id: 'user-2',
      name: 'Blocked User',
      email: 'blocked@example.com',
      role: 'ATTENDEE',
      status: 'BLOCKED',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    repositoryMocks.changeUserStatus.mockResolvedValue({
      kind: 'UPDATED',
      user: updatedUser,
    });

    const result = await userService.changeUserStatus('admin-1', 'user-2', { status: 'BLOCKED' });

    expect(result).toEqual(updatedUser);
    expect(repositoryMocks.changeUserStatus).toHaveBeenCalledOnce();
  });
});
