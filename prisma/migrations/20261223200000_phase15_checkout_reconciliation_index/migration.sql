-- This index depends on checkout_creation_started_at, introduced by
-- 20261223180000_add_checkout_creation_claim.
CREATE INDEX "payments_status_checkout_creation_started_at_idx"
ON "payments"("status", "checkout_creation_started_at");
