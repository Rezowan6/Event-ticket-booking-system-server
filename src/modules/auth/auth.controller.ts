import type { Request, Response } from 'express';
import { env } from '../../configs/env.js';
import { refreshCookieOptions, clearRefreshCookieOptions } from '../../configs/cookie.js';
import { sendResponse } from '../../utils/sendResponse.js';
import { authService } from './auth.service.js';
import type { RegisterBody, LoginBody, GoogleLoginBody } from './auth.validation.js';
import type { AuthSessionResult } from './auth.interface.js';

function sendAuthSession(res: Response, result: AuthSessionResult, message: string): void {
  res.cookie(env.COOKIE_NAME, result.refreshTokenRaw, {
    ...refreshCookieOptions,
    maxAge: result.refreshCookieMaxAgeMs,
  });

  sendResponse({
    res,
    message,
    data: {
      accessToken: result.accessToken,
    },
  });
}

export class AuthController {
  register = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RegisterBody;
    const user = await authService.register(body);

    sendResponse({
      res,
      statusCode: 201,
      message: 'Registration successful',
      data: user,
    });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as LoginBody;
    const result = await authService.login(body);

    sendAuthSession(res, result, 'Login successful');
  };

  googleLogin = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as GoogleLoginBody;

    const result = await authService.googleLogin(body);

    sendAuthSession(res, result, 'Google login successful');
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const raw = req.cookies?.[env.COOKIE_NAME] as string | undefined;
    const result = await authService.refresh(raw);

    sendAuthSession(res, result, 'Token refreshed');
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const raw = req.cookies?.[env.COOKIE_NAME] as string | undefined;
    await authService.logout(raw);

    res.clearCookie(env.COOKIE_NAME, clearRefreshCookieOptions);

    sendResponse({
      res,
      message: 'Logged out',
      data: { loggedOut: true as const },
    });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const user = await authService.me(userId);

    sendResponse({
      res,
      message: 'Current user',
      data: user,
    });
  };
}

export const authController = new AuthController();
