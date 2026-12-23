import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import type { ApiErrorResponseBody } from '../utils/ApiResponse.js';
import { logger } from '../utils/logger.js';
import { env } from '../configs/env.js';

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.requestId;

  if (err instanceof ApiError) {
    const body: ApiErrorResponseBody = {
      success: false,
      message: err.message,
      code: err.code,
      requestId,
      ...(err.errors ? { errors: err.errors } : {}),
    };

    if (!err.isOperational || err.statusCode >= 500) {
      logger.error({ err, requestId }, err.message);
    } else {
      logger.warn({ err: { code: err.code, message: err.message }, requestId }, err.message);
    }

    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      message: issue.message,
    }));

    const body: ApiErrorResponseBody = {
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      requestId,
      errors,
    };

    res.status(400).json(body);
    return;
  }

  if (err instanceof Error && err.message.startsWith('CORS blocked')) {
    const body: ApiErrorResponseBody = {
      success: false,
      message: 'Origin not allowed',
      code: 'FORBIDDEN',
      requestId,
    };
    res.status(403).json(body);
    return;
  }

  logger.error({ err, requestId }, 'Unhandled error');

  const body: ApiErrorResponseBody = {
    success: false,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : String(err),
    code: 'INTERNAL_ERROR',
    requestId,
  };

  res.status(500).json(body);
}
