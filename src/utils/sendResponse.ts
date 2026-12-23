import type { Response } from 'express';
import type { ApiSuccessResponse, PaginationMeta } from './ApiResponse.js';

interface SendResponseOptions<T> {
  res: Response;
  statusCode?: number;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export function sendResponse<T>({
  res,
  statusCode = 200,
  message,
  data,
  meta,
}: SendResponseOptions<T>): void {
  const body: ApiSuccessResponse<T> = {
    success: true,
    message,
    data,
  };

  if (meta) {
    body.meta = meta;
  }

  res.status(statusCode).json(body);
}
