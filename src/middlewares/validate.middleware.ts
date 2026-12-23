import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { ApiError } from '../utils/ApiError.js';

type ValidationTarget = {
  body?: ZodTypeAny;
  params?: ZodTypeAny;
  query?: ZodTypeAny;
};

/**
 * Zod validation for body / params / query.
 * On success, replaces the corresponding request fields with parsed data.
 */
export function validate(schema: ValidationTarget): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schema.body) {
        const result = schema.body.safeParse(req.body);
        if (!result.success) {
          throw mapZodError(result.error.issues);
        }
        req.body = result.data;
      }

      if (schema.params) {
        const result = schema.params.safeParse(req.params);
        if (!result.success) {
          throw mapZodError(result.error.issues);
        }
        req.params = result.data as typeof req.params;
      }

      if (schema.query) {
        const result = schema.query.safeParse(req.query);
        if (!result.success) {
          throw mapZodError(result.error.issues);
        }
        Object.defineProperty(req, 'query', {
          value: result.data,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

function mapZodError(issues: Array<{ path: PropertyKey[]; message: string }>): ApiError {
  const errors = issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : undefined,
    message: issue.message,
  }));

  return ApiError.validation('Validation failed', errors);
}
