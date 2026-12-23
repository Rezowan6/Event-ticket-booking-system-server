-- Phase 11: coordinate Checkout Session creation with concurrent attendee cancellation.
-- A non-null claim prevents cancellation from releasing inventory while the Stripe
-- Session creation request is in flight or awaiting an idempotent retry.
ALTER TABLE "payments"
ADD COLUMN "checkout_creation_started_at" TIMESTAMP(3);
