export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SOLD_OUT'
  | 'INSUFFICIENT_INVENTORY'
  | 'IDEMPOTENCY_CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'BAD_REQUEST'
  | 'PAYMENT_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'DOMAIN_ERROR';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly isOperational: boolean;
  public readonly errors?: Array<{ field?: string; message: string }>;

  constructor(
    statusCode: number,
    message: string,
    code: ApiErrorCode = 'INTERNAL_ERROR',
    errors?: Array<{ field?: string; message: string }>,
    isOperational = true,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.errors = errors;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message: string, errors?: Array<{ field?: string; message: string }>) {
    return new ApiError(400, message, 'BAD_REQUEST', errors);
  }

  static validation(message: string, errors?: Array<{ field?: string; message: string }>) {
    return new ApiError(400, message, 'VALIDATION_ERROR', errors);
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message, 'UNAUTHORIZED');
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new ApiError(403, message, 'FORBIDDEN');
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, message, 'NOT_FOUND');
  }

  static conflict(message: string, code: ApiErrorCode = 'CONFLICT') {
    return new ApiError(409, message, code);
  }

  static domain(message: string) {
    return new ApiError(422, message, 'DOMAIN_ERROR');
  }

  static rateLimited(message = 'Too many requests') {
    return new ApiError(429, message, 'RATE_LIMITED');
  }

  static serviceUnavailable(message = 'Service temporarily unavailable') {
    return new ApiError(503, message, 'SERVICE_UNAVAILABLE');
  }

  static internal(message = 'Internal server error') {
    return new ApiError(500, message, 'INTERNAL_ERROR', undefined, false);
  }
}
