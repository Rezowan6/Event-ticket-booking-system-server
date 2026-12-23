import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';

export class HealthController {
  check(_req: Request, res: Response): void {
    sendResponse({
      res,
      message: 'OK',
      data: {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
    });
  }
}

export const healthController = new HealthController();
