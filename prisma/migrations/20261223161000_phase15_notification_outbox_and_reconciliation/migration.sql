-- Phase 15: durable notification delivery and Stripe reconciliation checkpoints.
-- Persist the Event title used by the original Checkout request so Stripe retries
-- always use identical line-item parameters, even if the Event is later renamed.
ALTER TABLE "booking_items"
ADD COLUMN "event_title_snapshot" VARCHAR(200);

UPDATE "booking_items" AS booking_item
SET "event_title_snapshot" = event_record."title"
FROM "ticket_types" AS ticket_type
JOIN "events" AS event_record ON event_record."id" = ticket_type."event_id"
WHERE booking_item."ticket_type_id" = ticket_type."id";

ALTER TABLE "booking_items"
ALTER COLUMN "event_title_snapshot" SET NOT NULL;

CREATE TYPE "NotificationOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'DEAD');
CREATE TYPE "NotificationType" AS ENUM ('BOOKING_CONFIRMED', 'REFUND_CONFIRMED');

ALTER TABLE "payments"
ADD COLUMN "stripe_reconciled_at" TIMESTAMP(3),
ADD COLUMN "stripe_reconciliation_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stripe_reconciliation_next_at" TIMESTAMP(3),
ADD COLUMN "checkout_success_url" TEXT,
ADD COLUMN "checkout_cancel_url" TEXT;

CREATE INDEX "payments_status_stripe_reconciliation_next_at_idx"
ON "payments"("status", "stripe_reconciliation_next_at");

CREATE INDEX "payments_status_checkout_creation_started_at_idx"
ON "payments"("status", "checkout_creation_started_at");

CREATE TABLE "notification_outbox" (
    "id" UUID NOT NULL,
    "dedupe_key" VARCHAR(191) NOT NULL,
    "type" "NotificationType" NOT NULL,
    "recipient_email" VARCHAR(255) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMP(3),
    "last_attempt_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "last_error" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_outbox_dedupe_key_key"
ON "notification_outbox"("dedupe_key");

CREATE INDEX "notification_outbox_status_available_at_idx"
ON "notification_outbox"("status", "available_at");

CREATE INDEX "notification_outbox_status_locked_at_idx"
ON "notification_outbox"("status", "locked_at");
