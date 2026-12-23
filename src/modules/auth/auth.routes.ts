import { Router } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { csrfProtection } from '../../middlewares/csrf.middleware.js';
import { authRateLimiter } from '../../middlewares/rateLimit.middleware.js';
import { authController } from './auth.controller.js';
import { registerBodySchema, loginBodySchema, googleLoginBodySchema } from './auth.validation.js';

const authRoutes = Router();

authRoutes.post(
  '/register',
  authRateLimiter,
  validate({ body: registerBodySchema }),
  asyncHandler(authController.register),
);

authRoutes.post(
  '/login',
  authRateLimiter,
  validate({ body: loginBodySchema }),
  asyncHandler(authController.login),
);

authRoutes.post(
  '/google',
  authRateLimiter,
  csrfProtection,
  validate({ body: googleLoginBodySchema }),
  asyncHandler(authController.googleLogin),
);

authRoutes.post('/refresh', authRateLimiter, csrfProtection, asyncHandler(authController.refresh));

authRoutes.post('/logout', csrfProtection, asyncHandler(authController.logout));

authRoutes.get('/me', authenticate, asyncHandler(authController.me));

export { authRoutes };
