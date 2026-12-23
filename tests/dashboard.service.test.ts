import { UserRole } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  getAttendeeDashboard: vi.fn(),
  getOrganizerDashboard: vi.fn(),
  getAdminDashboard: vi.fn(),
}));

vi.mock('../src/modules/dashboard/dashboard.repository.js', () => ({
  dashboardRepository: repositoryMocks,
}));

import { dashboardService } from '../src/modules/dashboard/dashboard.service.js';

describe('DashboardService', () => {
  beforeEach(() => vi.resetAllMocks());

  it('routes attendee dashboard requests to attendee-scoped queries', async () => {
    const result = { role: 'ATTENDEE' };
    repositoryMocks.getAttendeeDashboard.mockResolvedValue(result);

    await expect(dashboardService.getMyDashboard('attendee-id', UserRole.ATTENDEE)).resolves.toBe(
      result,
    );
    expect(repositoryMocks.getAttendeeDashboard).toHaveBeenCalledWith(
      'attendee-id',
      expect.any(Date),
    );
  });

  it('routes organizer dashboard requests to organizer-scoped queries', async () => {
    const result = { role: 'ORGANIZER' };
    repositoryMocks.getOrganizerDashboard.mockResolvedValue(result);

    await expect(dashboardService.getMyDashboard('organizer-id', UserRole.ORGANIZER)).resolves.toBe(
      result,
    );
    expect(repositoryMocks.getOrganizerDashboard).toHaveBeenCalledWith(
      'organizer-id',
      expect.any(Date),
    );
  });

  it('routes admin dashboard requests to global admin statistics', async () => {
    const result = { role: 'ADMIN' };
    repositoryMocks.getAdminDashboard.mockResolvedValue(result);

    await expect(dashboardService.getMyDashboard('admin-id', UserRole.ADMIN)).resolves.toBe(result);
    expect(repositoryMocks.getAdminDashboard).toHaveBeenCalledOnce();
  });
});
