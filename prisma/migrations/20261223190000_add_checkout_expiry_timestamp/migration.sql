-- Phase 11: persist the exact Stripe Checkout expiry used with its idempotency key.
-- Retries must reuse the original request parameters even after a network timeout.
ALTER TABLE "payments"
ADD COLUMN "checkout_expires_at" TIMESTAMP(3);
