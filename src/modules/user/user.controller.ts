import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { userService } from './user.service.js';
import type {
  AdminUserListQueryParams,
  UpdateMyProfileBody,
  UpdateUserRoleBody,
  UpdateUserStatusBody,
  UserIdParams,
} from './user.validation.js';

export class UserController {
  getMyProfile = async (req: Request, res: Response): Promise<void> => {
    const user = await userService.getMyProfile(req.user!.id);

    sendResponse({
      res,
      message: 'Profile fetched successfully',
      data: user,
    });
  };

  updateMyProfile = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as UpdateMyProfileBody;

    const user = await userService.updateMyProfile(req.user!.id, body);

    sendResponse({
      res,
      message: 'Profile updated successfully',
      data: user,
    });
  };

  listUsers = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as AdminUserListQueryParams;

    const result = await userService.listUsers(query);

    sendResponse({
      res,
      message: 'Users fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  changeUserRole = async (req: Request, res: Response): Promise<void> => {
    const { userId } = req.params as unknown as UserIdParams;
    const body = req.body as UpdateUserRoleBody;

    const user = await userService.changeUserRole(req.user!.id, userId, body, req.ip);

    sendResponse({
      res,
      message: 'User role updated successfully',
      data: user,
    });
  };

  changeUserStatus = async (req: Request, res: Response): Promise<void> => {
    const { userId } = req.params as unknown as UserIdParams;
    const body = req.body as UpdateUserStatusBody;

    const user = await userService.changeUserStatus(req.user!.id, userId, body, req.ip);

    sendResponse({
      res,
      message: 'User status updated successfully',
      data: user,
    });
  };
}

export const userController = new UserController();
