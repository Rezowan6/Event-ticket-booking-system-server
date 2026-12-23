import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorize } from '../../middlewares/authorize.middleware.js';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { userController } from './user.controller.js';
import {
  adminUserListQuerySchema,
  updateMyProfileBodySchema,
  updateUserRoleBodySchema,
  updateUserStatusBodySchema,
  userIdParamsSchema,
} from './user.validation.js';

const userRoutes = Router();
const adminUserRoutes = Router();

// User profile routes.
userRoutes.use(authenticate);

userRoutes.get('/me', asyncHandler(userController.getMyProfile));

userRoutes.patch(
  '/me',
  validate({ body: updateMyProfileBodySchema }),
  asyncHandler(userController.updateMyProfile),
);

// Admin user management routes.
adminUserRoutes.use(authenticate, authorize(UserRole.ADMIN));

adminUserRoutes.get(
  '/',
  validate({ query: adminUserListQuerySchema }),
  asyncHandler(userController.listUsers),
);

adminUserRoutes.patch(
  '/:userId/role',
  validate({
    params: userIdParamsSchema,
    body: updateUserRoleBodySchema,
  }),
  asyncHandler(userController.changeUserRole),
);

adminUserRoutes.patch(
  '/:userId/status',
  validate({
    params: userIdParamsSchema,
    body: updateUserStatusBodySchema,
  }),
  asyncHandler(userController.changeUserStatus),
);

export { userRoutes, adminUserRoutes };
