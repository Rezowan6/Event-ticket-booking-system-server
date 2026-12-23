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

// Authenticated user's own profile.
userRoutes.use(authenticate);

userRoutes.get('/me', asyncHandler(userController.getMyProfile));

userRoutes.patch(
  '/me',
  validate({ body: updateMyProfileBodySchema }),
  asyncHandler(userController.updateMyProfile),
);

// Admin-only user management.
userRoutes.get(
  '/',
  authorize(UserRole.ADMIN),
  validate({ query: adminUserListQuerySchema }),
  asyncHandler(userController.listUsers),
);

userRoutes.patch(
  '/:userId/role',
  authorize(UserRole.ADMIN),
  validate({
    params: userIdParamsSchema,
    body: updateUserRoleBodySchema,
  }),
  asyncHandler(userController.changeUserRole),
);

userRoutes.patch(
  '/:userId/status',
  authorize(UserRole.ADMIN),
  validate({
    params: userIdParamsSchema,
    body: updateUserStatusBodySchema,
  }),
  asyncHandler(userController.changeUserStatus),
);

export { userRoutes };
