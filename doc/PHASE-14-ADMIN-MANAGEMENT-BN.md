# Phase 14 — Admin Platform Management (Server)

## Scope and existing logic reused

The existing server already implemented and this phase reuses:
- `GET /dashboard/me` with role-scoped real database metrics, including Admin totals and currency-separated payment summaries.
- `GET /admin/users`, `PATCH /admin/users/:userId/role`, and `PATCH /admin/users/:userId/status`, including audit records, self-mutation protection, last-active-admin protection, and refresh-session revocation when blocked.
- `GET /admin/payments`, payment-review detail, and idempotent full-refund initiation with integer minor-unit amount bounds, date/status/currency filters. Stripe webhook remains the only finalizer of `REFUNDED`.

## Added endpoints

### `GET /admin/events`

Admin-only, paginated, read-only platform event list.

Query:
- `search`: event title, city, venue, organizer name/email.
- `status`, `category`, `from`, `to`.
- `sortBy`: `createdAt`, `startsAt`, `title`, `status`; `sortOrder`.
- `page`, `pageSize` (maximum 50).

Returns event details, safe organizer identity, ticket inventory counters and issued-ticket count. It does not expose ticket bearer codes or introduce Admin event mutations.

### `GET /admin/bookings`

Admin-only, paginated platform booking list.

Query:
- `search`: booking code, buyer name/email, event title snapshot.
- `status`, `currency`, `from`, `to`.
- `sortBy`: `createdAt`, `updatedAt`, `totalAmount`, `status`; `sortOrder`.
- `page`, `pageSize` (maximum 50).

Returns safe buyer data, immutable booking item/event snapshots and payment status/amount/currency. Stripe identifiers and ticket bearer codes are excluded.

## Implementation structure

- Event listing follows Event module repository → service → controller → routes.
- Booking listing follows Booking module repository → service → controller → routes.
- Existing shared Prisma client, pagination utilities, response envelope, authentication and Admin authorization middleware are reused.
- No Prisma schema change or migration is required.

## Tests and verification

Added Zod query validation tests and service delegation tests. These commits were authored through the GitHub repository connection; local `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` have not been executed in this environment. Run those checks before merging or deploying.
