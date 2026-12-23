# Event Ticket Booking System — Shared API Contract

> Canonical contract: `Rezowan6/Event-ticket-booking-system-server/doc/API-CONTRACT.md`.
> The client repository must keep an identical mirror at `doc/API-CONTRACT.md`.
> Any intentional change must update this file and both implementation plans in the same change.

## 1. Base path and envelopes

All routes are relative to `/api/v1`.

```ts
interface ApiResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: { page: number; pageSize: number; totalItems: number; totalPages: number };
}
interface ApiErrorResponse {
  success: false;
  message: string;
  code?: string;
  requestId?: string;
  errors?: Array<{ field?: string; message: string }>;
}
```

Paginated endpoints return the current page array directly in `data`; pagination values are in `meta`. Never add a second `{ items: ... }` wrapper.

HTTP status policy: 400 validation, 401 unauthenticated/blocked, 403 forbidden, 404 missing/non-disclosed, 409 inventory/state/idempotency conflict, 422 domain validation, 429 rate limit, 500 unexpected error.

## 2. Shared enums

```ts
type UserRole = 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';
type UserStatus = 'ACTIVE' | 'BLOCKED';
type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED';
type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'PAYMENT_REVIEW';
type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'REFUND_PENDING' | 'REFUNDED';
type TicketStatus = 'ACTIVE' | 'USED' | 'CANCELLED';
```

`PAYMENT_REVIEW` is only a `BookingStatus`, never a `PaymentStatus`. It may coexist with Payment `SUCCEEDED` but never issues a ticket or fulfills the booking.

## 3. Authentication

| Method | Route            | Request                                 | Success data                                |
| ------ | ---------------- | --------------------------------------- | ------------------------------------------- |
| POST   | `/auth/register` | `{ name, email, password }`             | `PublicUser` (201); no session is created   |
| POST   | `/auth/login`    | `{ email, password }`                   | `{ accessToken }` + HttpOnly refresh cookie |
| POST   | `/auth/google`   | `{ idToken }`                           | `{ accessToken }` + HttpOnly refresh cookie |
| POST   | `/auth/refresh`  | Refresh cookie + CSRF/origin validation | `{ accessToken }` + rotated cookie          |
| POST   | `/auth/logout`   | Refresh cookie + CSRF/origin validation | `{ loggedOut: true }`; clear cookie         |
| GET    | `/auth/me`       | Bearer access token                     | `PublicUser`                                |

`PublicUser` contains `id`, `name`, `email`, `role`, and `status` (plus safe public timestamps if returned). Register never accepts a role; all public signups become `ATTENDEE`. After login, Google login, or refresh, client calls `/auth/me` for the authoritative user and role. Refresh token is never readable by JavaScript; access JWT stays in client memory and is sent as a Bearer header.

## 4. Events and TicketTypes

`Event.category` is required on create, optional on update, normalized lowercase slug, stored as `String @db.VarChar(50)`, allowlist: `concert`, `conference`, `sports`, `festival`, `theater`, `workshop`, `exhibition`, `meetup`, `other`. Event create/update and `GET /events?category=` share the exact server constant and Zod validation.

| Method | Route                           | Access / contract                                                                                                    |
| ------ | ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GET    | `/events`                       | Public published events; query `search`, `city`, `category`, `from`, `to`, `sortBy`, `sortOrder`, `page`, `pageSize` |
| GET    | `/events/:eventId`              | Public published event details                                                                                       |
| GET    | `/organizer/events`             | Own Organizer events, paginated                                                                                      |
| POST   | `/events`                       | Organizer creates DRAFT; `category` required; server sets organizer/status/slug                                      |
| PATCH  | `/events/:eventId`              | Owner Organizer; category optional                                                                                   |
| DELETE | `/events/:eventId`              | Owner Organizer; hard delete only without historical dependencies                                                    |
| POST   | `/events/:eventId/publish`      | Owner Organizer; dedicated transition                                                                                |
| POST   | `/events/:eventId/cancel`       | Owner Organizer/Admin policy                                                                                         |
| GET    | `/events/:eventId/ticket-types` | Public if published; otherwise owner/admin                                                                           |
| POST   | `/events/:eventId/ticket-types` | Event owner Organizer                                                                                                |
| PATCH  | `/ticket-types/:ticketTypeId`   | Event owner Organizer                                                                                                |
| DELETE | `/ticket-types/:ticketTypeId`   | Event owner Organizer; deactivate if history exists                                                                  |

Event create fields: `title`, `category`, `description`, `venue`, `city`, `startsAt`, `endsAt`, `timezone`, optional `imageUrl`. Do not send `organizerId`, `status`, or `slug`. TicketType fields include `name`, optional `description`, integer `priceAmount` (minor units), 3-letter `currency`, `totalQuantity`, optional sales window, and `isActive` on update. All ticket types under one event must use the same currency because a booking has one currency. Sales windows must end no later than the event start. Inventory counters (`availableQuantity`, `reservedQuantity`, `soldQuantity`) are server-managed and read-only to clients. Capacity cannot be reduced below reserved plus sold quantity. Deleting a ticket type with booking history or committed inventory deactivates it instead of hard deleting it.

Event list default is `page=1`, `pageSize=12`, maximum pageSize 50. Sorting is allowlisted and deterministic. Invalid dates/category/sort/page return `400 VALIDATION_ERROR`. List data is `EventSummary[]` with pagination in `meta`.

## 5. Booking, payment, and ticket

`POST /bookings/checkout` requires an authenticated active ATTENDEE, `Idempotency-Key`, and body:

```json
{ "items": [{ "ticketTypeId": "ticket-type-id", "quantity": 2 }] }
```

Never send price, unitPrice, totalAmount, currency, buyerId, organizerId, bookingStatus, or paymentStatus. Server computes price and reserves inventory from the database.

Phase 11 booking + Stripe Checkout response `data`:

```ts
interface CreateBookingResponse {
  bookingId: string;
  bookingCode: string;
  status: BookingStatus;
  holdExpiresAt: string;
  checkoutUrl: string;
  totalAmount: number;
  currency: string;
  items: Array<{
    id: string;
    ticketTypeId: string;
    ticketNameSnapshot: string;
    eventTitleSnapshot: string;
    unitPriceSnapshot: number;
    quantity: number;
    lineTotal: number;
    ticketType: {
      event: {
        id: string;
        title: string;
        slug: string;
        city: string;
        venue: string;
        startsAt: string;
      };
    };
  }>;
  payments: Array<{
    id: string;
    provider: string;
    status: PaymentStatus;
    amount: number;
    currency: string;
    createdAt: string;
    updatedAt: string;
  }>;
}
```

The server creates a Stripe-hosted Checkout Session after the booking reservation commits. The response includes the verified HTTPS `checkoutUrl` and Stripe-aligned `holdExpiresAt`; raw Stripe Session IDs and PaymentIntent IDs are not included in the API JSON. Stripe appends its Session ID to the configured success URL as a reference only. First creation returns HTTP 201; a safe idempotent replay returns HTTP 200 and the same stored Checkout URL. The browser must redirect to `checkoutUrl`; opening the success URL does not confirm payment. Only Phase 12's verified webhook can mark Payment `SUCCEEDED` and Booking `CONFIRMED`. The server stores a SHA-256 request fingerprint alongside the unique buyer/key pair. Stripe Checkout creation uses a deterministic idempotency key derived from the internal Payment ID and immutable Event/ticket name, expiry and return-URL snapshots. Ambiguous network failures retain the hold for a safe retry; idempotency conflicts never release inventory. Unresolved creation is not retried after the provider idempotency retention window and is moved to payment review after the original hold expires.

| Method | Route                             | Access / contract                                                                                                                                                                                                                                                        |
| ------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/bookings/me`                    | Authenticated buyer's own paginated bookings                                                                                                                                                                                                                             |
| GET    | `/bookings/:bookingId`            | Authenticated booking owner only (regardless of their current role); includes booking and Payment statuses.                                                                                                                                                              |
| POST   | `/bookings/:bookingId/cancel`     | Authenticated booking owner; backend first expires an open Stripe Checkout Session, then releases inventory. If Stripe reports the Session complete or cannot be reached, the booking remains reserved and the API returns a safe conflict/service-unavailable response. |
| GET    | `/payments/me?page=1&pageSize=10` | ATTENDEE; own paginated payment attempts with booking status, ticket/event snapshots and payment status; Stripe IDs/secrets are never returned                                                                                                                           |
| GET    | `/tickets/me`                     | ATTENDEE's own paginated issued-ticket history; secure QR payload only for active, paid, confirmed tickets                                                                                                                                                               |
| GET    | `/tickets/:ticketId`              | ATTENDEE's own ticket detail; foreign ticket IDs return 404                                                                                                                                                                                                              |
| GET    | `/events/:eventId/tickets`        | Event-owning ORGANIZER or ADMIN; paginated; ticket bearer code is never returned                                                                                                                                                                                         |
| POST   | `/events/:eventId/check-in`       | Event-owning ORGANIZER; `{ ticketCode }`; atomic one-time check-in                                                                                                                                                                                                       |

Stripe return URLs:

- Success: `/checkout/success?bookingId=<bookingId>&session_id={CHECKOUT_SESSION_ID}`
- Cancel: `/checkout/cancel?bookingId=<bookingId>`

`bookingId` is only an authenticated lookup reference. `session_id` is optional reference data, never payment proof. Client fetches `GET /bookings/:bookingId`; verified Stripe webhooks alone confirm bookings and issue tickets.

## 6. Late payment and Admin refund

After inventory release, a verified late payment transitions Booking to `PAYMENT_REVIEW`; Payment may be `SUCCEEDED`, but no ticket is issued and inventory is not mutated. Hiring MVP uses Admin-reviewed full refund.

`POST /admin/bookings/:bookingId/refund` is Admin-only, request `{ reason: string }`, idempotent, and requires an eligible payment-review booking (at minimum Booking `PAYMENT_REVIEW` + Payment `SUCCEEDED`). Success sets both Booking and Payment to `REFUND_PENDING` and returns:

```ts
{ bookingId: string, bookingStatus: "REFUND_PENDING", paymentStatus: "REFUND_PENDING" }
```

Only verified Stripe refund webhook changes state to `REFUNDED`. Initiation alone is not confirmation. Actor, reason, provider reference, and transition are audited. Partial refunds are out of scope.

The Admin payment list supports optional `status`, three-letter `currency`, case-insensitive `search` across booking code/buyer name/email, inclusive `from`/`to` payment-created date filters, and bounded pagination (`pageSize` maximum 50). The payment-review detail endpoint only returns bookings currently in `PAYMENT_REVIEW`; internal Stripe PaymentIntent identifiers are not returned.

Refund initiation claims the Booking and Payment state in one Serializable transaction before calling Stripe. The Stripe refund request uses a deterministic idempotency key per booking. A definitive Stripe rejection restores the booking/payment to `PAYMENT_REVIEW`/`SUCCEEDED`; an ambiguous network result remains `REFUND_PENDING` so retry uses the same provider idempotency key. Neither a successful API response nor a Stripe refund object directly marks the database as `REFUNDED`; the verified `charge.refunded` webhook remains the sole finalizer.

## 7. Dashboard and Admin

| Method | Route                                       | Access                                                                   |
| ------ | ------------------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/dashboard/me`                             | Authenticated; scoped to current role                                    |
| GET    | `/admin/users`                              | Admin; search/filter/sort/pagination                                     |
| PATCH  | `/admin/users/:userId/role`                 | Admin; audit + last-admin guard                                          |
| PATCH  | `/admin/users/:userId/status`               | Admin; block/unblock + session revoke                                    |
| GET    | `/admin/events`                             | Admin, paginated                                                         |
| GET    | `/admin/bookings`                           | Admin, paginated                                                         |
| GET    | `/admin/payments`                           | Admin; filter by `status`, `currency`, `search`, `from`, `to`; paginated |
| GET    | `/admin/bookings/:bookingId/payment-review` | Admin; `PAYMENT_REVIEW` booking detail without raw Stripe identifiers    |
| POST   | `/admin/bookings/:bookingId/refund`         | Admin, eligible full refund                                              |

Revenue includes captured successful payments only; refunds and multi-currency values are separated. Organizer data is scoped to that organizer's events.

## 8. Client status rendering

- Booking `CONFIRMED` + Payment `SUCCEEDED`: paid/confirmed; show server-issued tickets.
- Booking `PENDING_PAYMENT`: processing; bounded polling allowed.
- Booking `EXPIRED` or `CANCELLED`: non-success; no tickets.
- Booking `PAYMENT_REVIEW` + Payment `SUCCEEDED`: “Payment received — under review”; no ticket and no fulfillment success.
- Booking/Payment `REFUND_PENDING`: refund processing.
- Booking/Payment `REFUNDED`: refund confirmed only after webhook-driven backend state.
- Payment `FAILED` is not a BookingStatus; never merge the enums.
- Stop polling on terminal state or bounded timeout; allow manual refresh.

## 9. Contract change procedure

Any route, DTO, enum, pagination, cookie/CORS/CSRF, or payment lifecycle change updates this file and its byte-identical client mirror, both implementation plans, and relevant code/tests/README in the same change. Do not mark client/server alignment complete while the mirrors differ.

### Appendix — Public event discovery query details (Phase 9)

`GET /events` accepts only these query parameters:

| Parameter       | Type / values                          | Default    | Behavior                                                                                                                 |
| --------------- | -------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `search`        | string, 1–100 chars                    | omitted    | Case-insensitive substring search across title, description, venue and city.                                             |
| `city`          | string, 2–100 chars                    | omitted    | Case-insensitive exact city match.                                                                                       |
| `category`      | canonical Event category               | omitted    | Uses the same `EVENT_CATEGORIES` allowlist as create/update.                                                             |
| `from`          | ISO-8601 datetime with timezone offset | omitted    | Includes events whose `startsAt` is at or after this instant.                                                            |
| `to`            | ISO-8601 datetime with timezone offset | omitted    | Includes events whose `startsAt` is at or before this instant.                                                           |
| `availableOnly` | `true` or `false`                      | `false`    | When true, requires at least one active ticket type with available inventory and an active sales window at request time. |
| `sortBy`        | `startsAt`, `createdAt`, `title`       | `startsAt` | Primary sort field; arbitrary Prisma fields are rejected.                                                                |
| `sortOrder`     | `asc` or `desc`                        | `asc`      | Sort direction.                                                                                                          |
| `page`          | integer 1–10000                        | `1`        | Bounded offset pagination.                                                                                               |
| `pageSize`      | integer 1–50                           | `12`       | Maximum 50 rows per request.                                                                                             |

The list query always scopes to `PUBLISHED` events. All supplied filters are combined with AND semantics; the `search` parameter internally searches its four fields with OR semantics. Sorting always adds `id ASC` as a deterministic tie-breaker. The list and count use the same filter in a PostgreSQL Repeatable Read transaction. Public list items deliberately omit `organizerId`, event status and internal organizer relations. Invalid/unknown query parameters and reversed date ranges return `400 VALIDATION_ERROR`.

## 10. Stripe webhook endpoint (Phase 12)

| Method | Route              | Access / contract                                                                         |
| ------ | ------------------ | ----------------------------------------------------------------------------------------- |
| POST   | `/webhooks/stripe` | Stripe provider only; original JSON body + valid `Stripe-Signature` required; no user JWT |

The server mounts this route at `/api/v1/webhooks/stripe` before JSON body parsing. Stripe must send `Content-Type: application/json`; the endpoint verifies the unmodified raw request bytes using `STRIPE_WEBHOOK_SECRET`. Missing/invalid signature returns HTTP 400. Missing Stripe configuration returns HTTP 503. A database processing failure returns 5xx so Stripe retries delivery.

Supported events:

- `checkout.session.completed`: confirms and issues tickets only when `payment_status=paid`.
- `checkout.session.async_payment_succeeded`: same verified fulfillment path for delayed payment methods.
- `checkout.session.async_payment_failed`: safely releases a pending reservation and marks its payment/booking failed/cancelled (or expired if its hold elapsed).
- `checkout.session.expired`: expires a still-pending booking and releases reserved inventory.
- `payment_intent.payment_failed`: records failure context; it does not release inventory while the Checkout Session may still be retried.
- `charge.refunded`: reconciles a full refund and cancels active issued tickets. Partial refunds require manual review and are not represented as a full refund.

All handled events require the configured Test/Live mode to match. Checkout fulfillment validates Session ID, metadata, client reference, amount, currency, payment mode and paid status against the database Payment/Booking snapshot. A successful payment received after reservation release becomes `PAYMENT_REVIEW`; it does not issue tickets or change inventory.

Webhook event deduplication and the resulting booking/payment/inventory/ticket changes are transactional. Re-delivery of a processed event returns HTTP 200 without issuing duplicate tickets. Unknown event types are acknowledged without business-state mutation.

The webhook endpoint is not a browser-facing endpoint. The frontend must never call it or set payment status. It should poll the authenticated booking detail endpoint and display tickets only when Booking is `CONFIRMED` and Payment is `SUCCEEDED`.

## 10. Phase 13 — Booking History, Issued Tickets & Organizer Check-in

### Attendee ticket history

| Method | Route                                          | Access                                   |
| ------ | ---------------------------------------------- | ---------------------------------------- |
| GET    | `/tickets/me?page=1&pageSize=10&status=ACTIVE` | ATTENDEE; current user's own tickets     |
| GET    | `/tickets/:ticketId`                           | ATTENDEE; current user's own ticket only |

Ticket list/detail returns ticket status, event summary, ticket name snapshot, booking code/status and safe payment confirmation information. The raw `ticketCode` field is never returned. `qrPayload` contains the random 256-bit ticket code only when the ticket is `ACTIVE`, its booking is `CONFIRMED`, and a `SUCCEEDED` payment exists. Otherwise `qrPayload=null`. The client renders that payload as a QR image; it must not place personal data or payment details inside the QR.

The ticket code is a bearer credential: do not log it, put it in analytics, or expose it in organizer ticket-list responses. Attendee endpoints are always scoped by authenticated `ownerId`; a foreign ticket ID returns 404.

### Organizer event ticket list and check-in

| Method | Route                                                       | Access                                                                           |
| ------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| GET    | `/events/:eventId/tickets?page=1&pageSize=10&status=ACTIVE` | Event-owning ORGANIZER or ADMIN; paginated; no ticket code                       |
| POST   | `/events/:eventId/check-in`                                 | Event-owning ORGANIZER only; body `{ "ticketCode": "<64 lowercase hex chars>" }` |

Check-in succeeds only when:

- Authenticated user owns the event.
- Event is `PUBLISHED` and current server time is between `startsAt` and `endsAt`.
- Ticket belongs to that event and is `ACTIVE`.
- Booking is `CONFIRMED` and at least one related Payment is `SUCCEEDED`.
- Conditional atomic update changes ticket from `ACTIVE` to `USED`; `checkedInAt` and `checkedInBy` are stored in the same transaction.

A second scan, cancelled ticket, unpaid/unconfirmed booking, wrong event, non-owner organizer, or out-of-window scan cannot consume the ticket. Duplicate scans return HTTP 409. The ticket transition and `TICKET_CHECKED_IN` AuditLog entry commit atomically. Admin may inspect event tickets but cannot perform organizer check-in.

No schema migration is needed: `IssuedTicket` already contains unique `ticketCode`, `status`, `checkedInAt`, and `checkedInBy`. No new runtime dependency is required; QR image rendering is a client presentation responsibility and the server exposes only the secure QR payload to its authenticated owner.

### Payment history response notes

`GET /payments/me` returns the authenticated attendee's Payment records in descending creation order with bounded pagination. Each item contains the payment ID/provider/status/amount/currency/timestamps and its related booking code/status plus ticket/event snapshots. The repository always scopes through `booking.buyerId = authenticated user ID`. Provider session IDs, PaymentIntent IDs, hosted Checkout URLs, webhook secrets and raw Stripe failure messages are excluded. Booking status and payment status remain separate fields; the endpoint never infers a successful booking from a browser redirect.
