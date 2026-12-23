-- Phase 11: persist the Stripe-hosted Checkout URL for safe idempotent retries.
-- Existing payment rows remain valid; the URL is nullable until Checkout is created.
ALTER TABLE "payments"
ADD COLUMN "stripe_checkout_session_url" TEXT;
