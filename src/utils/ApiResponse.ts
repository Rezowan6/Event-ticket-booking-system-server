export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorResponseBody {
  success: false;
  message: string;
  code?: string;
  requestId?: string;
  errors?: Array<{ field?: string; message: string }>;
}

export type ApiResponseBody<T> = ApiSuccessResponse<T> | ApiErrorResponseBody;
