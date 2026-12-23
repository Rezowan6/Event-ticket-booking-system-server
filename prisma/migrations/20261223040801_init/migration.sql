-- Inventory invariant: totalQuantity = available + reserved + sold; all non-negative
ALTER TABLE "ticket_types"
  ADD CONSTRAINT "ticket_types_quantities_non_negative"
  CHECK (
    "total_quantity" >= 0
    AND "available_quantity" >= 0
    AND "reserved_quantity" >= 0
    AND "sold_quantity" >= 0
  );

ALTER TABLE "ticket_types"
  ADD CONSTRAINT "ticket_types_inventory_invariant"
  CHECK (
    "total_quantity" = "available_quantity" + "reserved_quantity" + "sold_quantity"
  );

ALTER TABLE "ticket_types"
  ADD CONSTRAINT "ticket_types_price_non_negative"
  CHECK ("price_amount" >= 0);

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_total_amount_non_negative"
  CHECK ("total_amount" >= 0);

ALTER TABLE "booking_items"
  ADD CONSTRAINT "booking_items_quantity_positive"
  CHECK ("quantity" > 0);

ALTER TABLE "booking_items"
  ADD CONSTRAINT "booking_items_line_total_non_negative"
  CHECK ("line_total" >= 0 AND "unit_price_snapshot" >= 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_non_negative"
  CHECK ("amount" >= 0);