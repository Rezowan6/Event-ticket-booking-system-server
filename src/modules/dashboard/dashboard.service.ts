import { UserRole } from '@prisma/client';
import { ApiError } from '../../utils/ApiError.js';
import { dashboardRepository } from './dashboard.repository.js';

export class DashboardService {
  getMyDashboard(userId: string, role: UserRole) {
    const now = new Date();

    switch (role) {
      case UserRole.ATTENDEE:
        return dashboardRepository.getAttendeeDashboard(userId, now);
      case UserRole.ORGANIZER:
        return dashboardRepository.getOrganizerDashboard(userId, now);
      case UserRole.ADMIN:
        return dashboardRepository.getAdminDashboard();
      default:
        throw ApiError.forbidden('Dashboard is not available for this role');
    }
  }
}

export const dashboardService = new DashboardService();
