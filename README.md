# Event Ticket Booking System — Server

A modular-monolith REST API for an event ticket booking platform. Organizers publish events and ticket types, attendees reserve tickets and pay through Stripe Checkout, and administrators manage platform users and review payment activity.

**Runtime:** Node.js 20+ · **Framework:** Express 5 · **Language:** TypeScript · **Database:** PostgreSQL · **ORM:** Prisma · **Payment:** Stripe Checkout (Test Mode for the assessment)

---

## Project Links

| Resource | Link |
| --- | --- |
| Live frontend | [Event Ticket Booking System](https://event-ticket-booking-system-client.vercel.app) |
| Frontend repository | [Rezowan6/Event-ticket-booking-system-client](https://github.com/Rezowan6/Event-ticket-booking-system-client) |
| Backend repository | [Rezowan6/Event-ticket-booking-system-server](https://github.com/Rezowan6/Event-ticket-booking-system-server) |
| Backend API base URL | [https://event-ticket-booking-system-server.onrender.com/api/v1](https://event-ticket-booking-system-server.onrender.com/api/v1) |
| Backend health endpoint | [https://event-ticket-booking-system-server.onrender.com/health](https://event-ticket-booking-system-server.onrender.com/health) |

The frontend URL above is the project URL supplied for this application. A backend production URL is intentionally not guessed or fabricated.

## Problem Statement

Event organizers need a way to publish events, define ticket categories and quantities, manage sales, and validate attendees at the venue. Attendees need to discover events, reserve tickets, pay securely, and access their issued tickets. The platform also needs administrator-level visibility into users, bookings, payments, and account status.

This server provides the backend APIs and business rules for those workflows. PostgreSQL is the source of truth for booking, payment, and inventory state.

## Roles and Permissions

| Role | Main permissions |
| --- | --- |
| **ATTENDEE** | Browse and search published events; create and view own bookings; view own payment and ticket history; cancel an eligible own booking; manage own profile. |
| **ORGANIZER** | Create and manage own events and ticket types; publish/cancel own events; view bookings, ticket sales and revenue for own events; list and check in tickets for own events. An organizer cannot access another organizer's data. |
| **ADMIN** | View and manage platform users; change user roles; block/unblock accounts; view platform events, bookings, dashboards and payments; review eligible late-payment cases and initiate a full refund. |

Public registration always creates an \`ATTENDEE\`. A client-supplied role, owner ID, price, inventory count, or payment status is never trusted as an authorization or financial source.

## Features

### Authentication and account security
- Email/password registration and login with bcrypt password hashing.
- Google ID token login with server-side token verification.
- Short-lived JWT access token and rotating refresh-token session.
- Refresh token delivered through an HttpOnly cookie; its hash is stored in the database.
- Role-based route authorization and account-status checks. Blocking a user revokes their active refresh sessions and prevents access with an old access token.
- Zod validation, rate limiting, origin checks for cookie-authenticated flows, Helmet security headers, structured request logging, and centralized error handling.

### Event and ticket-type management
- Organizer-owned Event and TicketType CRUD.
- Event draft, publish, and cancel workflows.
- Public event discovery with search, city/category/date/availability filters, allowlisted sorting, and bounded pagination.
- Server-side ownership checks; inventory values are managed by the server.
- Ticket capacity and sales-window rules; historical ticket types are deactivated rather than destructively deleted where required.

### Booking and inventory
- Attendee checkout with server-calculated price and currency.
- Temporary inventory reservation with atomic database updates and transaction protection against overselling.
- Required \`Idempotency-Key\` with request fingerprint checking for safe retries.
- Booking cancellation and expiry paths that release reserved inventory only once.
- Booking and payment history scoped to the authenticated user.

### Stripe Checkout and payment lifecycle
- Stripe-hosted Checkout Session creation in Test Mode.
- Raw-body Stripe webhook signature verification.
- Webhook event deduplication and idempotent payment/booking state transitions.
- Checkout amount, currency, mode, metadata, and database booking/payment association checks.
- Late successful payments after inventory release move to \`PAYMENT_REVIEW\`; they do not issue tickets or consume inventory again.
- Admin-reviewed full refund for eligible payment-review bookings. A verified Stripe refund webhook, not the refund request response, finalizes the \`REFUNDED\` state.

### Tickets, dashboards, and administration
- Ticket issuance only after verified payment confirmation.
- Attendee ticket history and secure QR payload for active, paid, confirmed tickets.
- Organizer event ticket list and atomic one-time check-in.
- Role-specific database-backed dashboards for Attendee, Organizer, and Admin.
- Admin user management, event/booking/payment lists, payment review, refund initiation, and audit history.

### Background operations and notifications
- Background worker for pending booking expiry and Stripe Checkout reconciliation.
- Durable notification outbox for booking confirmation and refund confirmation emails.
- Resend email provider integration with bounded retries and idempotency.
- Audit records for important event, account, booking, payment, and refund actions.
- Graceful shutdown: stop background scheduling, drain active work, close the HTTP server, and disconnect Prisma.

## Booking and Payment Workflow

1. An Organizer creates an event and configures one or more ticket types.
2. An Attendee discovers a published event and selects ticket quantities.
3. The server validates the event, ticket sales window, inventory, and requested quantity.
4. The server calculates the amount from database prices and atomically reserves inventory. It creates a pending booking and payment record.
5. The server creates a Stripe Checkout Session using a stable idempotency key and returns a hosted \`checkoutUrl\`.
6. The Attendee completes payment on Stripe Checkout.
7. Stripe sends the event to \`POST /api/v1/webhooks/stripe\`. The server verifies the signature and reconciles the event against the persisted booking/payment.
8. Only the verified webhook can confirm the booking, mark payment successful, convert reserved inventory to sold inventory, and issue tickets.
9. The Attendee views their booking and tickets. The Organizer can check in a valid ticket once.

**Important:** The browser success redirect is not proof of payment. A booking must not be shown as paid/confirmed, and tickets must not be treated as issued, unless the server reports the verified final state.

## Tech Stack

| Area | Technology |
| --- | --- |
| Runtime / API | Node.js, Express 5 |
| Language | TypeScript |
| Database | PostgreSQL |
| ORM / migrations | Prisma ORM |
| Validation | Zod |
| Authentication | bcrypt, jsonwebtoken, google-auth-library |
| Payment | Stripe Node SDK / Checkout |
| Email | Resend REST API |
| Security | Helmet, CORS, cookie-parser, express-rate-limit |
| Logging | Pino, pino-http |
| Tests | Vitest |
| Code quality | ESLint, Prettier |

## Architecture

The project follows a modular-monolith design with clear layer responsibilities:

\`Repository → Service → Controller → Routes\`

- **Repository:** Prisma database queries and persistence operations.
- **Service:** Business rules, authorization/ownership decisions, state transitions, and transaction orchestration.
- **Controller:** HTTP request/response mapping; kept thin.
- **Routes:** Endpoint registration, authentication/authorization middleware, and Zod validation.

Main source layout:

\`\`\`text
prisma/
  schema.prisma
  migrations/
  seed.ts
src/
  app.ts
  server.ts
  configs/
  database/
  middlewares/
  modules/
    auth/
    user/
    event/
    ticketType/
    booking/
    payment/
      gateways/stripe/
    ticket/
    dashboard/
    notification/
    health/
  jobs/
  routes/
  types/
  utils/
tests/
  unit and API tests
  integration/
doc/
  API-CONTRACT.md
  EVENT-TICKET-BOOKING-SERVER-IMPLEMENTATION-PHASE-PLAN-BN.md
\`\`\`

## API Overview

All application routes use the \`/api/v1\` prefix. The full request/response contract, query filters, DTOs, and status semantics are maintained in [doc/API-CONTRACT.md](doc/API-CONTRACT.md).

| Area | Main endpoints |
| --- | --- |
| Health | \`GET /health\` |
| Authentication | \`POST /auth/register\`, \`POST /auth/login\`, \`POST /auth/google\`, \`POST /auth/refresh\`, \`POST /auth/logout\`, \`GET /auth/me\` |
| Profile | \`GET /users/me\`, \`PATCH /users/me\` |
| Public events | \`GET /events\`, \`GET /events/:eventId\` |
| Organizer events | \`GET /organizer/events\`, \`POST /events\`, \`PATCH /events/:eventId\`, \`DELETE /events/:eventId\`, \`POST /events/:eventId/publish\`, \`POST /events/:eventId/cancel\` |
| Ticket types | \`GET /events/:eventId/ticket-types\`, \`GET /organizer/events/:eventId/ticket-types\`, \`POST /events/:eventId/ticket-types\`, \`PATCH /ticket-types/:ticketTypeId\`, \`DELETE /ticket-types/:ticketTypeId\` |
| Booking | \`POST /bookings/checkout\`, \`GET /bookings/me\`, \`GET /bookings/:bookingId\`, \`POST /bookings/:bookingId/cancel\` |
| Payments | \`GET /payments/me\`, \`GET /payments/checkout-return\` |
| Tickets | \`GET /tickets/me\`, \`GET /tickets/:ticketId\`, \`GET /events/:eventId/tickets\`, \`POST /events/:eventId/check-in\` |
| Dashboard | \`GET /dashboard/me\` |
| Admin | \`GET /admin/users\`, \`PATCH /admin/users/:userId/role\`, \`PATCH /admin/users/:userId/status\`, \`GET /admin/events\`, \`GET /admin/bookings\`, \`GET /admin/payments\`, \`GET /admin/bookings/:bookingId/payment-review\`, \`POST /admin/bookings/:bookingId/refund\` |
| Stripe webhook | \`POST /webhooks/stripe\` (full path: \`/api/v1/webhooks/stripe\`) |

The API uses a consistent success/error envelope and bounded pagination. Private resources are scoped to the authenticated owner or role. Internal Stripe identifiers and ticket bearer codes are not exposed in ordinary API responses.

## Prerequisites

- Node.js **20 or later** (CI currently runs on Node.js 22).
- npm.
- PostgreSQL database.
- Stripe account with Test Mode access for checkout testing.
- Stripe CLI for local webhook forwarding.
- Google OAuth Client ID only when testing Google login.
- Resend API key and a verified sender address when testing email delivery.

## Local Setup

### 1. Clone and install

\`\`\`bash
git clone https://github.com/Rezowan6/Event-ticket-booking-system-server.git
cd Event-ticket-booking-system-server
npm ci
\`\`\`

### 2. Configure environment variables

Copy the example file:

\`\`\`bash
cp .env.example .env
\`\`\`

On Windows PowerShell:

\`\`\`powershell
Copy-Item .env.example .env
\`\`\`

Create a local PostgreSQL database, then configure the values in \`.env\`.

| Variable group | Variables | Purpose |
| --- | --- | --- |
| App / URLs | \`NODE_ENV\`, \`PORT\`, \`FRONTEND_URL\`, \`API_BASE_URL\` | Runtime mode, server port, exact allowed browser origin, and API URL. |
| Database | \`DATABASE_URL\`, \`DIRECT_URL\` | PostgreSQL application/pool connection and direct migration connection. |
| Test database | \`TEST_DATABASE_URL\` | Dedicated database used only for PostgreSQL integration tests. |
| JWT / cookies | \`ACCESS_TOKEN_SECRET\`, \`REFRESH_TOKEN_SECRET\`, token expiry values, \`COOKIE_*\` | Strong token secrets (at least 32 characters) and refresh-cookie policy. |
| Google | \`GOOGLE_CLIENT_ID\` | Google ID token audience/client configuration. |
| Stripe | \`STRIPE_SECRET_KEY\`, \`STRIPE_WEBHOOK_SECRET\`, \`STRIPE_MODE\`, \`STRIPE_CURRENCY\`, \`STRIPE_CHECKOUT_SESSION_MINUTES\` | Stripe Checkout and signed webhook verification. |
| Booking | \`BOOKING_HOLD_MINUTES\`, \`MAX_TICKETS_PER_BOOKING\` | Reservation duration and per-booking ticket limit. |
| Email | \`RESEND_API_KEY\`, \`EMAIL_FROM\` | Resend delivery credentials and verified sender. Configure both together. |
| Worker / logs | \`BACKGROUND_JOBS_ENABLED\`, \`JOB_POLL_INTERVAL_MS\`, \`JOB_BATCH_SIZE\`, \`JOB_STALE_LOCK_MINUTES\`, \`LOG_LEVEL\`, \`TRUST_PROXY\` | Background worker, logging, and reverse-proxy behavior. |

Do not commit \`.env\` or real secrets. Keep local, test, and production credentials separate. The full variable template and example defaults are in [.env.example](.env.example).

### 3. Generate Prisma Client and run migrations

\`\`\`bash
npm run prisma:generate
npm run prisma:migrate:dev
\`\`\`

### 4. Add local demo data

\`\`\`bash
npm run seed
\`\`\`

The seed is idempotent for its sample users and events. It creates the demo accounts and sample events described below. Run it only against a local/development database; do not run the demo seed against a production database.

### 5. Start the development server

\`\`\`bash
npm run dev
\`\`\`

The API listens on \`http://localhost:5000\` by default. Check:

- Health: [http://localhost:5000/health](http://localhost:5000/health)
- API base: \`http://localhost:5000/api/v1\`

Set \`FRONTEND_URL\` to the exact origin used by your local frontend. Cookie-based refresh requests must include credentials.

## Local Demo Accounts

After \`npm run seed\`, these local-only demo users are available:

| Role | Email | Password |
| --- | --- | --- |
| ADMIN | \`admin@example.com\` | \`Password123!\` |
| ORGANIZER | \`organizer@example.com\` | \`Password123!\` |
| ATTENDEE | \`attendee@example.com\` | \`Password123!\` |

**Security warning:** These are public, temporary development credentials—not production accounts. The seed script sets the same password for all three users and resets those seeded accounts when re-run. Never use these credentials for a deployed public demo with real data. Create separate temporary demo accounts, use unique strong passwords, and remove/disable them after assessment.

The seed also creates:
- A published sample event named **Dhaka Music Festival 2027**, with General Admission and VIP ticket types.
- A draft sample event named **Private Workshop (Draft)**.

The published event's start date is generated relative to the date when the seed runs.

## Stripe Test Mode and Local Webhook Testing

1. Set \`STRIPE_MODE=test\` and configure a Stripe test secret key in \`STRIPE_SECRET_KEY\`.
2. Start the backend with \`npm run dev\`.
3. Install and authenticate the [Stripe CLI](https://docs.stripe.com/stripe-cli).
4. Forward Stripe events to the local webhook route:

   \`\`\`bash
   stripe listen --forward-to localhost:5000/api/v1/webhooks/stripe
   \`\`\`

5. Copy the webhook signing secret printed by the CLI (it starts with \`whsec_\`) into \`STRIPE_WEBHOOK_SECRET\`, then restart the server if required.
6. Log in as a seeded Attendee, create a booking through the frontend or API, and complete the returned Stripe-hosted Checkout URL using a Stripe test payment method.
7. The Stripe CLI forwards the real Checkout event to the local server. Inspect the server logs and fetch the authenticated booking to confirm the server-side state.

Use a real checkout flow for end-to-end verification. A generic manually triggered event without the matching persisted booking/payment metadata is not a substitute for completing Checkout. Do not mark a booking paid from the browser success URL. See the [Stripe testing guide](https://docs.stripe.com/testing) for test payment methods.

Webhook endpoint behavior:
- The route receives the original raw request body and verifies \`Stripe-Signature\`.
- Invalid signatures are rejected.
- Duplicate events are handled idempotently.
- Amount, currency, Stripe mode, Checkout Session, and booking/payment associations are checked before fulfillment.
- Verified payment events are the source of truth for booking confirmation and ticket issuance.

## Token Storage and Session Security

- **Access token:** The client keeps the short-lived access JWT in memory and sends it as a Bearer token. It is not persisted in \`localStorage\`.
- **Refresh token:** The server sends it in an HttpOnly cookie with secure, environment-appropriate SameSite settings. JavaScript cannot read the cookie. The database stores a token hash rather than the raw refresh token.
- **Refresh rotation:** A successful refresh rotates the refresh-token session. Logout revokes the session and clears the cookie.
- **Why not localStorage?** JavaScript-readable persistent storage makes a stolen token easier to extract during an XSS incident. Keeping the access token in memory limits persistence; HttpOnly prevents client-side scripts from directly reading the refresh token. This reduces exposure but does not eliminate XSS or CSRF risks, so the API also uses origin checks, secure cookie settings, exact CORS origins, validation, and rate limiting.

For production cross-site frontend/backend deployments, the current environment validation requires \`COOKIE_SECURE=true\` and \`COOKIE_SAME_SITE=none\`. Configure HTTPS and set \`TRUST_PROXY=true\` only when the hosting platform's trusted reverse-proxy setup requires it.

## Key Design Decision: Reservation + Verified Webhook

The system does not decrement inventory only after a browser redirects to a success page. That approach can oversell the last ticket and can incorrectly treat a redirect as payment proof.

Instead, the booking service reserves inventory atomically before creating Checkout. The inventory invariant is:

\`\`\`text
totalQuantity = availableQuantity + reservedQuantity + soldQuantity
\`\`\`

The reservation transaction and idempotency key protect against parallel requests and duplicate client submissions. Stripe then handles payment. Only a signature-verified, idempotently processed webhook can convert reserved quantity to sold quantity and issue tickets. This separates payment-provider communication from the database source of truth and prevents duplicate webhook delivery from issuing duplicate tickets.

## Testing and Quality Checks

Run the available checks from the project root:

\`\`\`bash
npm run prisma:generate
npm run typecheck
npm run typecheck:tests
npm run lint
npm run format:check
npm run test
npm run test:integration
npm run build
\`\`\`

The test suite includes unit/API, security, payment/webhook, notification/background-job, and PostgreSQL inventory-race coverage. Integration tests require a dedicated PostgreSQL database configured through \`TEST_DATABASE_URL\`; do not point it at a database containing data you need to preserve.

GitHub Actions runs the verification workflow on pushes to \`main\` and pull requests targeting \`main\`. Check the [Actions tab](https://github.com/Rezowan6/Event-ticket-booking-system-server/actions) for the latest run result. A command listed here is a test instruction, not a claim that it has passed in every environment.

## Production Deployment Notes

The production deployment procedure is tracked as **Phase 17** in the [Server Implementation Phase Plan](doc/EVENT-TICKET-BOOKING-SERVER-IMPLEMENTATION-PHASE-PLAN-BN.md).

Typical production commands:

\`\`\`bash
npm ci
npm run prisma:generate
npm run build
npm run prisma:migrate:deploy
npm start
\`\`\`

Before exposing the API:
- Configure a managed PostgreSQL database and the correct pooled/direct connection URLs.
- Set all required production secrets through the hosting provider's secret manager.
- Configure the exact deployed frontend origin in \`FRONTEND_URL\`.
- Use HTTPS, \`COOKIE_SECURE=true\`, and \`COOKIE_SAME_SITE=none\` for the cross-site deployment setup.
- Configure \`TRUST_PROXY\` to match the hosting provider's proxy topology.
- Configure Stripe Test Mode webhook delivery to \`/api/v1/webhooks/stripe\` and store its signing secret server-side.
- Configure \`RESEND_API_KEY\` and \`EMAIL_FROM\` together when production background jobs are enabled.
- Apply migrations with \`prisma migrate deploy\`; do not use \`prisma migrate dev\` against production.
- Set up database backups, log monitoring, and an operational process for failed/dead notification outbox records.
- Verify health, CORS, refresh-cookie behavior, webhook delivery, and restart/shutdown behavior before calling the deployment complete.

**Deployment status:** The project owner has provided the Render backend URL above. The README records its API base and health endpoint. Runtime availability, database readiness, deployed CORS/refresh-cookie behavior, and Stripe webhook delivery should still be smoke-tested before claiming that every Phase 17 operational acceptance check has passed.

## Known Limitations and Scope

- Stripe Test Mode is the assessment integration scope. Live-money payment activation and merchant-country eligibility are separate deployment/business requirements and are not claimed as completed here.
- Only full refunds are implemented for the eligible payment-review flow; partial refunds are outside the current scope.
- The server returns a secure \`qrPayload\`; QR image rendering is a client-side presentation responsibility. Ticket bearer codes must not be logged or exposed in organizer ticket-list responses.
- Email delivery depends on valid Resend credentials and a verified sender domain. With background jobs enabled in production, both email variables must be configured.
- Notification retries are bounded. Exhausted/dead outbox records require operator review rather than indefinite automatic retries.
- The Render backend URL is published as [https://event-ticket-booking-system-server.onrender.com](https://event-ticket-booking-system-server.onrender.com); operational health, database connectivity, CORS/refresh-cookie behavior, and Stripe webhook delivery should be verified independently.

## Documentation

- [Shared API Contract](doc/API-CONTRACT.md)
- [Server Implementation Phase Plan (বাংলা)](doc/EVENT-TICKET-BOOKING-SERVER-IMPLEMENTATION-PHASE-PLAN-BN.md)
- [Agent / contributor instructions](AGENTS.md)
- [Environment template](.env.example)

## License

This repository is an assessment project. The package metadata currently declares the project as \`UNLICENSED\`.
