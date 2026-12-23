import { describe, expect, it } from 'vitest';
import {
  createPaginationMeta,
  getPaginationOffset,
} from '../src/utils/pagination.util.js';

describe('shared pagination utilities', () => {
  it('calculates a zero-based database offset from a one-based page', () => {
    expect(getPaginationOffset(1, 12)).toBe(0);
    expect(getPaginationOffset(3, 20)).toBe(40);
  });

  it('builds canonical metadata for populated and empty result sets', () => {
    expect(createPaginationMeta(2, 10, 21)).toEqual({
      page: 2,
      pageSize: 10,
      totalItems: 21,
      totalPages: 3,
    });
    expect(createPaginationMeta(1, 12, 0)).toEqual({
      page: 1,
      pageSize: 12,
      totalItems: 0,
      totalPages: 0,
    });
  });
});
