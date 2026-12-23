-- Phase 10: persist a canonical request fingerprint for idempotent booking retries.
-- Existing rows remain nullable for backward compatibility; all new booking requests
-- created by the booking service write a 64-character SHA-256 fingerprint.
ALTER TABLE "bookings"
ADD COLUMN "idempotency_request_hash" CHAR(64);

ALTER TABLE "bookings"
ADD CONSTRAINT "bookings_idempotency_request_hash_format_check"
CHECK (
  "idempotency_request_hash" IS NULL
  OR "idempotency_request_hash" ~ '^[0-9a-f]{64}$'
);
