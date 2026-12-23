import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { dashboardService } from './dashboard.service.js';

export class DashboardController {
  getMine = async (req: Request, res: Response): Promise<void> => {
    const dashboard = await dashboardService.getMyDashboard(req.user!.id, req.user!.role);

    sendResponse({
      res,
      message: 'Dashboard fetched successfully',
      data: dashboard,
    });
  };
}

export const dashboardController = new DashboardController();
