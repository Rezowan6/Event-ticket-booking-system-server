export function getExponentialBackoffMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) {
    throw new RangeError('Backoff attempt must be a positive safe integer');
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs <= 0) {
    throw new RangeError('Backoff base delay must be a positive finite number');
  }
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < baseDelayMs) {
    throw new RangeError('Backoff maximum delay must be finite and >= base delay');
  }

  const exponent = Math.min(attempt - 1, 30);
  return Math.min(baseDelayMs * 2 ** exponent, maxDelayMs);
}
