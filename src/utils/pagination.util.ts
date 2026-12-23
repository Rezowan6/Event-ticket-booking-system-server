import type { PaginationMeta } from './ApiResponse.js';

/**
 * Converts validated page/pageSize values into a Prisma-compatible offset.
 * Input validation belongs to each endpoint's Zod query schema.
 */
export function getPaginationOffset(page: number, pageSize: number): number {
  return (page - 1) * pageSize;
}

/**
 * Builds the canonical pagination metadata shared by all paginated modules.
 */
export function createPaginationMeta(
  page: number,
  pageSize: number,
  totalItems: number,
): PaginationMeta {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}
