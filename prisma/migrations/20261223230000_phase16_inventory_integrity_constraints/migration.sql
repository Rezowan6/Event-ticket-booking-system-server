-- Phase 16: enforce invariants at the database boundary as well as in services.
-- Deliberately fail deployment if existing rows violate these rules; do not silently
-- rewrite financial or inventory history during a security/reliability migration.

ALTER TABLE "ticket_types"
ADD CONSTRAINT "ticket_types_inventory_non_negative_check"
CHECK (
  "price_amount" >= 0
  AND "total_quantity" >= 0
  AND "available_quantity" >= 0
  AND "reserved_quantity" >= 0
  AND "sold_quantity" >= 0
);

ALTER TABLE "ticket_types"
ADD CONSTRAINT "ticket_types_inventory_balance_check"
CHECK (
  "total_quantity"::BIGINT =
    "available_quantity"::BIGINT
    + "reserved_quantity"::BIGINT
    + "sold_quantity"::BIGINT
);

ALTER TABLE "booking_items"
ADD CONSTRAINT "booking_items_quantity_and_amount_check"
CHECK (
  "quantity" > 0
  AND "unit_price_snapshot" >= 0
  AND "line_total" >= 0
  AND "line_total"::BIGINT =
    "unit_price_snapshot"::BIGINT * "quantity"::BIGINT
);

ALTER TABLE "bookings"
ADD CONSTRAINT "bookings_total_amount_non_negative_check"
CHECK ("total_amount" >= 0);

ALTER TABLE "payments"
ADD CONSTRAINT "payments_amount_non_negative_check"
CHECK ("amount" >= 0);
