import { describe, expect, it } from 'vitest';
import { getExponentialBackoffMs } from '../src/utils/backoff.util.js';

describe('getExponentialBackoffMs', () => {
  it('doubles the delay per attempt and caps at the configured maximum', () => {
    expect(getExponentialBackoffMs(1, 1_000, 30_000)).toBe(1_000);
    expect(getExponentialBackoffMs(2, 1_000, 30_000)).toBe(2_000);
    expect(getExponentialBackoffMs(6, 1_000, 30_000)).toBe(30_000);
  });

  it('rejects invalid attempts and delay configuration', () => {
    expect(() => getExponentialBackoffMs(0, 1_000, 30_000)).toThrow(RangeError);
    expect(() => getExponentialBackoffMs(1, 0, 30_000)).toThrow(RangeError);
    expect(() => getExponentialBackoffMs(1, 2_000, 1_000)).toThrow(RangeError);
  });
});
