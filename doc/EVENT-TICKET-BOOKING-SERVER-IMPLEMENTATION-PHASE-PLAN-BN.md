# Event Ticket Booking System — Server Implementation Phase Plan (বাংলা)

> **Project:** Event Ticket Booking System  
> **Purpose:** Web Instructor Trainee Hiring Task — Task 1-এর server-side implementation  
> **Reference architecture:** [Rezowan6/Mess — module/monthly-settlement-payments/server](https://github.com/Rezowan6/Mess/tree/module/monthly-settlement-payments/server)  
> **Stack:** Node.js + Express 5 + TypeScript + PostgreSQL + Prisma ORM + Stripe Checkout (Test/Sandbox mode)  
> **Architecture:** Modular monolith — `Repository → Service → Controller → Routes`  
> **Document language:** বাংলা; code, identifiers, package names ও technical terms English.

---

## 1. এই ডকুমেন্টের উদ্দেশ্য

এই plan অনুসরণ করে একদম project setup থেকে শুরু করে complete, testable ও deployable backend তৈরি করতে হবে। Hiring Task-এর কোনো mandatory server-side requirement বাদ দেওয়া যাবে না। প্রতিটি phase শেষ হলে তার acceptance criteria যাচাই করে পরের phase শুরু করতে হবে।

এই document শুধু feature list নয়। এখানে থাকবে:

- Project setup, package/dependency, configuration ও environment variables.
- Modular folder/file structure.
- PostgreSQL database design এবং Prisma models.
- Authentication, JWT, Google login ও role-based authorization.
- Event এবং Ticket Type-এর complete CRUD, ownership validation, search/filter/sort/pagination.
- Booking, temporary ticket reservation এবং overselling/double-booking prevention.
- Stripe Checkout test-mode integration, server-side verification ও webhook handling.
- Role-wise dashboards, admin user management এবং payment overview.
- Testing, security, deployment, README এবং final acceptance checklist.

## 2. Hiring Task-এর সঙ্গে Project-এর Mapping

### 2.1 Project topic

**Event Ticket Booking System** — Organizer event তৈরি ও publish করবে; Attendee event browse করে ticket নির্বাচন, booking এবং Stripe Checkout-এর মাধ্যমে payment করবে। Payment server-side webhook দিয়ে verified হলে booking confirm হবে এবং ticket issue হবে। Admin platform-এর users, roles, account status, events, bookings ও payments পর্যবেক্ষণ করবে।

### 2.2 Roles

শুধু তিনটি role থাকবে:

| Role        | কাজ ও অনুমতি                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ATTENDEE`  | Public event browse/search; নিজের booking তৈরি ও দেখা; নিজের ticket/history দেখা; policy অনুমতি দিলে নিজের booking cancel করা; নিজের profile update করা।                                                              |
| `ORGANIZER` | নিজের event ও ticket type তৈরি, দেখা, update, publish/cancel করা; নিজের event-এর bookings, ticket sales, revenue ও check-in overview দেখা; অন্য Organizer-এর data দেখা বা পরিবর্তন করা যাবে না।                        |
| `ADMIN`     | সব users/events/bookings/payments দেখা; user role পরিবর্তন; user block/unblock; platform-wide stats ও payment overview দেখা; প্রয়োজন অনুযায়ী event/account moderation। Admin-এর sensitive action audit log-এ রাখতে হবে। |

**Role assignment policy:** Public registration-এ client কখনো role পাঠাতে পারবে না; server সব নতুন account-কে `ATTENDEE` করবে। `ORGANIZER` promotion কেবল Admin-এর authorized action বা নির্ধারিত organizer-approval flow দিয়ে হবে। `ADMIN` role public registration, Google payload বা সাধারণ user update দিয়ে পাওয়া যাবে না।

### 2.3 Mandatory requirement mapping

| Hiring requirement                       | এই server-এ implementation                                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 2–3 roles এবং role-wise dashboard        | `ATTENDEE`, `ORGANIZER`, `ADMIN`; `/dashboard/me` role অনুযায়ী আলাদা database aggregation ফেরত দেবে।               |
| Admin user list, role change, block      | Admin-only `/admin/users` endpoints; audit log ও last-admin protection।                                           |
| Email/password auth                      | Register, login, refresh, logout, me; password hash, JWT verification।                                            |
| Google login                             | Google ID token server-side verification; account linking safety।                                                 |
| JWT এবং role middleware                  | সব private API-তে `authenticate`; role-specific route-এ `authorize`। Role/status database থেকে authoritative হবে। |
| Private frontend routes                  | Frontend contract-এ protected route ও `returnTo` redirect support; server `/auth/me` দেয়।                         |
| Full CRUD at least two tables            | Organizer-owned `Event` এবং `TicketType` full CRUD; attendee-owned profile/booking actions-ও ownership protected। |
| Owner-only edit/delete                   | Service/Repository query-তে `organizerId` বা `buyerId` দিয়ে ownership enforce।                                    |
| Search/filter/sort/pagination            | Public event listing এবং Admin user listing server-side query support করবে।                                       |
| Client + server validation               | Server Zod validation বাধ্যতামূলক; frontend একই contract অনুসরণ করবে।                                                |
| Browse → details → book → pay → database | Public events → event detail → booking hold → Stripe Checkout → verified webhook → confirmed booking/ticket।      |
| Server-side payment verification         | Stripe signature verified webhook ছাড়া booking paid/confirmed হবে না।                                             |
| Booking status/business rule             | Booking state machine, ticket inventory hold, no overselling, expiry/release।                                     |
| User history/payment status              | Attendee নিজের booking/payment history দেখতে পারবে।                                                               |
| Admin payment overview                   | Admin dashboard ও paginated payments endpoint।                                                                    |
| Deployment and reload-safe API           | Express production server; health endpoint; Prisma migrations; CORS/proxy configuration।                          |

---

## 3. Architecture ও Engineering Rules

### 3.1 Reference architecture থেকে যা অনুসরণ করতে হবে

Reference Mess server-এ `src/modules/<module>`-এর মধ্যে feature-based file separation আছে। Auth module-এ `auth.repository.ts`, `auth.service.ts`, `auth.controller.ts`, `auth.routes.ts` এবং `auth.validation.ts` আলাদা। Central middleware, shared utilities, centralized routes, global error handling ও app/server bootstrap আলাদা রাখা হয়েছে। এই design-টাই নতুন project-এ ব্যবহার করতে হবে।

Reference-এর Sequelize/MySQL model/configuration copy করা যাবে না। Database access হবে Prisma Client দিয়ে।

### 3.2 Layer responsibility

| Layer                 | দায়িত্ব                                                                                                      | যা করা যাবে না                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `repository`          | Prisma query, filtering, pagination, transaction-এর query helper, database read/write।                      | HTTP request/response, role policy, Stripe SDK orchestration। |
| `service`             | Business rules, ownership, status transition, transaction orchestration, Stripe gateway call orchestration। | Express `Request`/`Response` সরাসরি ব্যবহার।                   |
| `controller`          | Request data service-এ পাঠানো, HTTP status/response ফেরত দেওয়া।                                             | Prisma query বা business logic লেখা।                          |
| `routes`              | Endpoint composition; auth, role middleware, validation, controller wiring।                                 | Business rule implement করা।                                  |
| `validation`          | Zod schema for body/params/query।                                                                           | Database mutation বা authorization করা।                       |
| `interface` / `types` | DTO, service input/output, shared module type।                                                              | Duplicate model definition তৈরি করা।                          |

### 3.3 Mandatory implementation conventions

1. প্রতিটি বড় feature নিজস্ব module-এ থাকবে; এক ফাইলে সব logic রাখা যাবে না।
2. Database access centralized Prisma client ব্যবহার করবে; প্রতিটি module আলাদা Prisma instance তৈরি করবে না।
3. Service-ই domain rule-এর source of truth হবে; frontend-এর button hide করাকে security ধরা যাবে না।
4. Controller thin থাকবে এবং consistent API response format ব্যবহার করবে।
5. সব async route error centralized error handler-এ যাবে।
6. সব write operation-এর আগে Zod validation হবে।
7. Ownership check server-side query-তেই enforce করতে হবে; client পাঠানো `organizerId`, `buyerId`, `role`, `price`, `paymentStatus` বিশ্বাস করা যাবে না।
8. `price` minor unit integer-এ রাখতে হবে; JavaScript floating-point দিয়ে টাকা হিসাব করা যাবে না।
9. সব status transition allowlisted হবে; generic status update endpoint থাকবে না।
10. Stripe বা Email provider failure-এর কারণে database transaction-এর ভিতরে দীর্ঘ network request চালানো যাবে না।
11. List endpoint-এ maximum page size, allowlisted sort field এবং deterministic secondary sort থাকবে।
12. Public API-তে password hash, refresh token hash, raw OAuth token, Stripe secret বা internal stack trace expose করা যাবে না।
13. Important admin, payment, booking ও event state change audit log-এ রাখতে হবে।
14. প্রতিটি phase-এ typecheck, lint ও relevant tests green না হলে পরের phase শুরু করা যাবে না।

---

## 4. Recommended Server Folder Structure

প্রস্তাবিত structure reference branch-এর modular pattern-এর সঙ্গে সামঞ্জস্যপূর্ণ। প্রয়োজন অনুযায়ী file বাড়ানো যাবে, তবে layer separation ভাঙা যাবে না।

```text
server/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── configs/
│   │   ├── env.ts
│   │   ├── cors.ts
│   │   └── cookie.ts
│   ├── database/
│   │   └── prisma.ts
│   ├── middlewares/
│   │   ├── authenticate.middleware.ts
│   │   ├── authorize.middleware.ts
│   │   ├── validate.middleware.ts
│   │   ├── asyncHandler.ts
│   │   ├── rateLimit.middleware.ts
│   │   ├── csrf.middleware.ts
│   │   ├── requestId.middleware.ts
│   │   ├── notFound.middleware.ts
│   │   └── globalErrorHandler.ts
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.interface.ts
│   │   │   ├── auth.validation.ts
│   │   │   ├── auth.repository.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.controller.ts
│   │   │   └── auth.routes.ts
│   │   ├── user/
│   │   │   ├── user.interface.ts
│   │   │   ├── user.validation.ts
│   │   │   ├── user.repository.ts
│   │   │   ├── user.service.ts
│   │   │   ├── user.controller.ts
│   │   │   └── user.routes.ts
│   │   ├── event/
│   │   │   ├── event.interface.ts
│   │   │   ├── event.validation.ts
│   │   │   ├── event.repository.ts
│   │   │   ├── event.service.ts
│   │   │   ├── event.controller.ts
│   │   │   └── event.routes.ts
│   │   ├── ticketType/
│   │   │   ├── ticketType.interface.ts
│   │   │   ├── ticketType.validation.ts
│   │   │   ├── ticketType.repository.ts
│   │   │   ├── ticketType.service.ts
│   │   │   ├── ticketType.controller.ts
│   │   │   └── ticketType.routes.ts
│   │   ├── booking/
│   │   │   ├── booking.interface.ts
│   │   │   ├── booking.validation.ts
│   │   │   ├── booking.repository.ts
│   │   │   ├── booking.service.ts
│   │   │   ├── booking.policy.ts
│   │   │   ├── booking.controller.ts
│   │   │   └── booking.routes.ts
│   │   ├── payment/
│   │   │   ├── payment.interface.ts
│   │   │   ├── payment.validation.ts
│   │   │   ├── payment.repository.ts
│   │   │   ├── payment.service.ts
│   │   │   ├── payment.controller.ts
│   │   │   ├── payment.routes.ts
│   │   │   └── gateways/
│   │   │       └── stripe/
│   │   │           ├── stripe.client.ts
│   │   │           ├── stripe.gateway.ts
│   │   │           ├── stripe.webhook.service.ts
│   │   │           └── stripe.webhook.controller.ts
│   │   ├── ticket/
│   │   │   ├── ticket.interface.ts
│   │   │   ├── ticket.validation.ts
│   │   │   ├── ticket.repository.ts
│   │   │   ├── ticket.service.ts
│   │   │   ├── ticket.controller.ts
│   │   │   └── ticket.routes.ts
│   │   ├── dashboard/
│   │   │   ├── dashboard.repository.ts
│   │   │   ├── dashboard.service.ts
│   │   │   ├── dashboard.controller.ts
│   │   │   └── dashboard.routes.ts
│   │   ├── admin/
│   │   │   ├── admin.validation.ts
│   │   │   ├── admin.repository.ts
│   │   │   ├── admin.service.ts
│   │   │   ├── admin.controller.ts
│   │   │   └── admin.routes.ts
│   │   ├── webhook/
│   │   │   └── webhook.routes.ts
│   │   ├── auditLog/
│   │   │   ├── auditLog.repository.ts
│   │   │   └── auditLog.service.ts
│   │   └── health/
│   │       ├── health.controller.ts
│   │       └── health.routes.ts
│   ├── jobs/
│   │   ├── bookingExpiry.job.ts
│   │   └── index.ts
│   ├── utils/
│   │   ├── ApiError.ts
│   │   ├── ApiResponse.ts
│   │   ├── sendResponse.ts
│   │   ├── password.util.ts
│   │   ├── jwt.util.ts
│   │   ├── tokenHash.util.ts
│   │   ├── pagination.util.ts
│   │   ├── logger.ts
│   │   └── date.util.ts
│   ├── types/
│   │   └── express.d.ts
│   └── routes/
│       └── index.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── security/
│   └── helpers/
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

**Module boundaries:** `ticketType` event-owned inventory manage করবে; `booking` reservation lifecycle চালাবে; `payment/gateways/stripe` Stripe-specific code রাখবে; `webhook` external webhook route expose করবে; `dashboard` role-specific aggregated read model তৈরি করবে। Stripe SDK সরাসরি controller-এ import করা যাবে না।

---

## 5. Third-party Packages ও Tooling

Package version project setup-এর সময় compatible current stable version install করতে হবে; plan-এ fixed version pin করা হচ্ছে না। `prisma` এবং `@prisma/client` একই compatible release line-এ রাখতে হবে। Lockfile commit করতে হবে।

### 5.1 Runtime dependencies

| Package                    | কেন লাগবে                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| `express`                  | HTTP API server; Express 5 preferred।                                                          |
| `@prisma/client`           | PostgreSQL query ও transaction।                                                                |
| `stripe`                   | Stripe Checkout Session, webhook event এবং refund API।                                         |
| `bcrypt`                   | Password hash/compare।                                                                         |
| `jsonwebtoken`             | Access JWT এবং refresh JWT sign/verify।                                                        |
| `google-auth-library`      | Google ID token server-side verify। Passport প্রয়োজন হবে না, যদি ID-token flow ব্যবহার করা হয়।   |
| `zod`                      | Body/params/query/environment validation।                                                      |
| `helmet`                   | HTTP security headers।                                                                         |
| `cors`                     | নির্দিষ্ট frontend origin allow করা।                                                             |
| `cookie-parser`            | HttpOnly refresh-token cookie পড়া।                                                             |
| `express-rate-limit`       | Login/register/refresh/checkout/API abuse protection।                                          |
| `dotenv`                   | Local environment loading; production-এ hosting environment variables ব্যবহার।                  |
| `pino` + `pino-http`       | Structured logging এবং request logging।                                                        |
| `qrcode`                   | Bonus ticket QR render/generate; raw ticket secret expose না করে random ticket code ব্যবহার।    |
| `resend` অথবা `nodemailer` | Optional booking confirmation ও account email। একটিই বেছে নিতে হবে।                            |
| `node-cron`                | Optional booking hold expiry cleanup job; deployment platform cron থাকলে সেটিও ব্যবহার করা যায়। |

### 5.2 Development dependencies

`typescript`, `tsx`, `prisma`, `@types/node`, `@types/express`, `@types/bcrypt`, `@types/jsonwebtoken`, `@types/cookie-parser`, `@types/cors`, `vitest`, `supertest`, `@types/supertest`, `eslint`, `prettier`, `pino-pretty` এবং প্রয়োজনে `tsc-alias`।

- `vitest` unit/integration test runner হিসেবে ব্যবহার করা যাবে।
- `supertest` Express API integration test করবে।
- Node built-in test runner-ও গ্রহণযোগ্য; project জুড়ে একটিই runner consistent রাখতে হবে।
- Stripe CLI local webhook forwarding ও test event trigger করার জন্য development tool।

### 5.3 Install/setup commands

```bash
mkdir event-ticket-booking
cd event-ticket-booking
mkdir server
cd server
npm init -y

npm install express @prisma/client stripe bcrypt jsonwebtoken google-auth-library zod helmet cors cookie-parser express-rate-limit dotenv pino pino-http qrcode
npm install -D typescript tsx prisma @types/node @types/express @types/bcrypt @types/jsonwebtoken @types/cookie-parser @types/cors vitest supertest @types/supertest eslint prettier pino-pretty

npx tsc --init
npx prisma init --datasource-provider postgresql
```

Email/cron dependencies optional phase-এ যোগ করবে। প্রথম phase-এ অপ্রয়োজনীয় dependency install করা যাবে না।

### 5.4 Suggested scripts

`package.json`-এ অন্তত নিচের scripts configure করতে হবে:

```json
{
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc",
    "start": "node dist/server.js",
    "typecheck": "tsc --noEmit",
    "lint": "eslint .",
    "format": "prettier --write .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "prisma:generate": "prisma generate",
    "prisma:migrate:dev": "prisma migrate dev",
    "prisma:migrate:deploy": "prisma migrate deploy",
    "prisma:studio": "prisma studio",
    "seed": "tsx prisma/seed.ts"
  }
}
```

Build output `dist/` এবং TypeScript configuration একই import convention অনুসরণ করবে। Production start command compiled JS চালাবে; production server-এ `tsx watch` ব্যবহার করা যাবে না।

---

## 6. Environment Variables ও Secrets

`.env.example` commit করা যাবে; `.env` এবং real secret GitHub-এ push করা যাবে না। `.gitignore`-এ `.env`, `.env.*` (কিন্তু `.env.example` বাদ), `node_modules`, `dist`, logs ও coverage থাকবে।

```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000
API_BASE_URL=http://localhost:5000

DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/event_ticket_booking
# Hosted PostgreSQL-এ pooled runtime URL এবং direct migration URL আলাদা হলে ব্যবহার করবে
DIRECT_URL=

ACCESS_TOKEN_SECRET=replace-with-long-random-secret
REFRESH_TOKEN_SECRET=replace-with-another-long-random-secret
ACCESS_TOKEN_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_IN=7d
COOKIE_NAME=refreshToken
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
COOKIE_DOMAIN=

GOOGLE_CLIENT_ID=

STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
STRIPE_MODE=test
STRIPE_CURRENCY=usd
STRIPE_CHECKOUT_SESSION_MINUTES=65

BOOKING_HOLD_MINUTES=30
MAX_TICKETS_PER_BOOKING=10

EMAIL_FROM=
RESEND_API_KEY=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=

LOG_LEVEL=debug
TRUST_PROXY=false
```

**Environment rules:**

1. `env.ts` Zod দিয়ে required/optional variable validate করবে এবং startup-এ ভুল configuration থাকলে app boot fail করবে।
2. Stripe secret key ও webhook secret শুধু backend-এ থাকবে। `NEXT_PUBLIC_`/frontend variable-এ Stripe secret রাখা যাবে না।
3. Google OAuth-এর `GOOGLE_CLIENT_ID` server-এ configure হবে; client-এ একই public client ID ব্যবহার করা স্বাভাবিক, কিন্তু client secret থাকলে তা server-only।
4. Production cookie অবশ্যই `Secure`, `HttpOnly`, উপযুক্ত `SameSite`, সঠিক domain ও HTTPS ব্যবহার করবে। Cross-site deployment হলে `SameSite=None; Secure` এবং CSRF design পুনরায় যাচাই করতে হবে।
5. `DATABASE_URL` production secret manager/hosting environment-এ রাখতে হবে।
6. Test key ও live key আলাদা; hiring demo-তে শুধু `sk_test_...` এবং test webhook secret ব্যবহার করতে হবে।
7. `STRIPE_MODE=test` থাকলে `livemode=true` webhook accept করা যাবে না। Production live migration আলাদা explicit deployment decision হবে।

---

## 7. Database Design — PostgreSQL + Prisma

প্রথমে ERD আঁকতে হবে, তারপর Prisma schema লিখতে হবে। `schema.prisma`-এর enum, relation, index এবং unique constraint database invariant ঠিক করবে। Money integer minor unit-এ রাখা হবে; যেমন USD হলে cents। Currency event/ticket type-এ explicit থাকবে।

### 7.1 Core models

| Model                | গুরুত্বপূর্ণ fields                                                                                                                                                                                      | উদ্দেশ্য                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `User`               | `id`, `name`, `email` unique, `passwordHash?`, `role`, `status`, `emailVerifiedAt?`, `createdAt`, `updatedAt`                                                                                       | সব account, role ও active/blocked status। Google-only user-এর passwordHash null হতে পারে।          |
| `OAuthAccount`       | `id`, `userId`, `provider`, `providerAccountId`, `createdAt`; unique `(provider, providerAccountId)`                                                                                                | Google identity link; একই Google account duplicate হওয়া আটকাবে।                                    |
| `RefreshToken`       | `id`, `userId`, `tokenHash` unique, `familyId`, `expiresAt`, `revokedAt?`, `replacedByTokenHash?`, timestamps                                                                                       | Hashed refresh-token storage, rotation ও logout/reuse detection।                                   |
| `Event`              | `id`, `organizerId`, `title`, `slug` unique, `category`, `description`, `venue`, `city`, `startsAt`, `endsAt`, `timezone`, `status`, `imageUrl?`, timestamps                                        | Organizer-owned event; required normalized category slug public discovery filter-এর জন্য ব্যবহৃত হবে। |
| `TicketType`         | `id`, `eventId`, `name`, `description?`, `priceAmount`, `currency`, `totalQuantity`, `availableQuantity`, `reservedQuantity`, `soldQuantity`, `salesStartAt?`, `salesEndAt?`, `isActive`            | Event-এর ticket tier এবং inventory।                                                                |
| `Booking`            | `id`, `bookingCode` unique, `buyerId`, `status`, `totalAmount`, `currency`, `idempotencyKey?`, `holdExpiresAt?`, `paymentReviewReason?`, `paymentReviewAt?`, `paymentReviewResolvedAt?`, timestamps | Attendee-এর booking/checkout lifecycle; late-payment/refund review metadata।                       |
| `BookingItem`        | `id`, `bookingId`, `ticketTypeId`, `ticketNameSnapshot`, `unitPriceSnapshot`, `quantity`, `lineTotal`                                                                                               | Booking-এর সময় ticket name/price snapshot।                                                         |
| `Payment`            | `id`, `bookingId`, `provider`, `status`, `amount`, `currency`, `stripeCheckoutSessionId` unique, `stripePaymentIntentId?` unique, `failureReason?`, timestamps                                      | একাধিক payment attempt-এর record ও payment status।                                                 |
| `IssuedTicket`       | `id`, `ticketCode` unique, `bookingItemId`, `eventId`, `ownerId`, `status`, `checkedInAt?`, `checkedInBy?`, timestamps                                                                              | Payment confirmed হওয়ার পর issue হওয়া individual ticket।                                           |
| `StripeWebhookEvent` | `id`, `stripeEventId` unique, `eventType`, `processingStatus`, `processedAt?`, timestamps                                                                                                           | Duplicate webhook idempotency ও processing record।                                                 |
| `AuditLog`           | `id`, `actorId?`, `action`, `entityType`, `entityId`, `metadata` JSON, `ipAddress?`, `createdAt`                                                                                                    | Admin/critical business action trail।                                                              |

### 7.2 Enums / state values

```text
UserRole: ATTENDEE | ORGANIZER | ADMIN
UserStatus: ACTIVE | BLOCKED

EventStatus: DRAFT | PUBLISHED | CANCELLED | COMPLETED

BookingStatus:
  PENDING_PAYMENT
  CONFIRMED
  EXPIRED
  CANCELLED
  COMPLETED
  REFUND_PENDING
  REFUNDED
  PAYMENT_REVIEW

PaymentStatus: PENDING | SUCCEEDED | FAILED | EXPIRED | REFUND_PENDING | REFUNDED

TicketStatus: ACTIVE | USED | CANCELLED
WebhookProcessingStatus: RECEIVED | PROCESSED | FAILED
```

**Category contract:** `Event.category` হবে required normalized lowercase slug (`String @db.VarChar(50)`); এই project-এর allowlist: `concert`, `conference`, `sports`, `festival`, `theater`, `workshop`, `exhibition`, `meetup`, `other`। Event create, update এবং `GET /events?category=...` একই shared constant ও Zod allowlist ব্যবহার করবে। নতুন category যোগ করলে constant, validation, seed data ও tests একসঙ্গে update করতে হবে। আলাদা category table/enum এই scope-এ প্রয়োজন নেই।

**`PAYMENT_REVIEW` contract:** `PAYMENT_REVIEW` কেবল `BookingStatus`-এর state, `PaymentStatus` নয়। Stripe payment verified হলেও booking hold release হয়ে গেলে অথবা payment/session data reconcile করা না গেলে booking `PAYMENT_REVIEW` হবে। এই অবস্থায় ticket issue বা inventory mutation করা যাবে না। `paymentReviewReason`, `paymentReviewAt`, `paymentReviewResolvedAt` booking-এ রাখা এবং Admin action `AuditLog`-এ record করা বাধ্যতামূলক।

Normal successful payment-এ booking `CONFIRMED` + payment `SUCCEEDED` হলে UI “Paid” দেখাতে পারে। `PAYMENT_REVIEW` হলে UI “Payment received — under review” দেখাবে; payment success-কে ticket fulfillment হিসেবে ধরা যাবে না।

### 7.3 Inventory fields-এর invariant

প্রতিটি TicketType-এর জন্য নিচের invariant বজায় রাখতে হবে:

```text
totalQuantity = availableQuantity + reservedQuantity + soldQuantity
```

- Checkout শুরুর সময় `availableQuantity` কমবে এবং `reservedQuantity` বাড়বে।
- Payment confirmed হলে `reservedQuantity` কমবে এবং `soldQuantity` বাড়বে।
- Payment fail/expiry হলে `reservedQuantity` কমবে এবং `availableQuantity` বাড়বে।
- Sold/Reserved ticket বাদ দিয়ে capacity কমানো যাবে না।
- Admin/Organizer manual edit দিয়ে `availableQuantity` বা `soldQuantity` arbitrary update করতে পারবে না; inventory service-ই পরিবর্তন করবে।

Prisma migration-এ প্রয়োজন হলে PostgreSQL `CHECK` constraint যোগ করতে হবে, যাতে application bug হলেও negative quantity বা invariant violation database reject করে।

### 7.4 Essential indexes and constraints

- `User.email` unique; `OAuthAccount(provider, providerAccountId)` unique।
- `Event.slug` unique; `(organizerId, createdAt)` index; `(status, startsAt)` index; `(status, category, startsAt)` এবং প্রয়োজনমতো `(status, city, startsAt)` composite index।
- `TicketType(eventId, isActive)` index।
- `Booking.bookingCode` unique; `(buyerId, createdAt)` index; `(status, holdExpiresAt)` index।
- `BookingItem(bookingId)` এবং `BookingItem(ticketTypeId)` index।
- `Payment.stripeCheckoutSessionId` unique; `stripePaymentIntentId` nullable unique; `(status, createdAt)` index।
- `IssuedTicket.ticketCode` unique; `(eventId, status)` index; `(ownerId, createdAt)` index।
- `StripeWebhookEvent.stripeEventId` unique।
- `AuditLog(entityType, entityId, createdAt)` index।
- Foreign-key delete policy explicit হবে। Historical booking/payment থাকা Event/TicketType hard-delete করা যাবে না।

---

## 8. API Contract ও Role Matrix

সব endpoint `/api/v1` prefix-এর অধীনে থাকবে। এই repository-র canonical request/response/enum/pagination contract হলো `doc/API-CONTRACT.md`; client repository-তে একই file mirror রাখতে হবে। নিচের route table তার summary। সব success response `ApiResponse<T>` wrapper ব্যবহার করবে: `success`, `message`, `data`, optional pagination `meta`; error response-এ `success=false`, `message`, optional `code` ও `requestId` থাকবে।

### 8.1 Auth APIs

| Method | Endpoint         | Access                | কাজ                                               |
| ------ | ---------------- | --------------------- | ------------------------------------------------- |
| `POST` | `/auth/register` | Public                | Email/password register; default role `ATTENDEE`। |
| `POST` | `/auth/login`    | Public                | Credentials verify; access JWT + refresh cookie।  |
| `POST` | `/auth/google`   | Public                | Google ID token verify করে login/register।        |
| `POST` | `/auth/refresh`  | Refresh cookie + CSRF | Refresh token rotate করে নতুন access token।        |
| `POST` | `/auth/logout`   | Auth/refresh cookie   | Refresh token revoke ও cookie clear।              |
| `GET`  | `/auth/me`       | Authenticated         | Current user ও role/status data।                  |

`POST /auth/google` body exact `{ idToken: string }`। Register success-এ `data` হবে `PublicUser` (HTTP 201; session create হবে না)। Login, Google login ও refresh success-এ `data: { accessToken: string }`; refresh cookie server-set/rotate হবে। Client এরপর `GET /auth/me` call করে authoritative `PublicUser` নেবে। `GET /auth/me`-এর `data` সরাসরি `PublicUser`; logout-এর `data: { loggedOut: true }`। PublicUser-এ `id`, `name`, `email`, `role`, `status` ও safe profile timestamps থাকবে; password/token data থাকবে না。

Optional: `POST /auth/forgot-password`, `POST /auth/reset-password`, email verification। Task-এর core login Google/password; এগুলো optional কিন্তু security/UX improvement।

### 8.2 Event APIs

| Method   | Endpoint                   | Access                       | কাজ                                                                      |
| -------- | -------------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `GET`    | `/events`                  | Public                       | Published event list; server-side search/filter/sort/pagination।         |
| `GET`    | `/organizer/events`        | Organizer                    | নিজের draft/published/cancelled events list; status filter ও pagination। |
| `GET`    | `/events/:eventId`         | Public                       | Event details, active ticket types, available quantity।                  |
| `POST`   | `/events`                  | Organizer                    | নিজের draft event create।                                                |
| `PATCH`  | `/events/:eventId`         | Owner Organizer/Admin policy | Event update; ownership enforce।                                         |
| `DELETE` | `/events/:eventId`         | Owner Organizer/Admin policy | শুধু safe draft/no booking হলে hard delete; অন্যথায় cancel/archive policy।  |
| `POST`   | `/events/:eventId/publish` | Owner Organizer              | Publish rule validate করে public করা।                                    |
| `POST`   | `/events/:eventId/cancel`  | Owner Organizer/Admin        | Event cancel; affected bookings/refund policy process।                   |

### 8.3 Ticket Type APIs

| Method   | Endpoint                        | Access                                           | কাজ                                                                   |
| -------- | ------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| `GET`    | `/events/:eventId/ticket-types` | Public if event published; owner/admin otherwise | Ticket tier list।                                                     |
| `POST`   | `/events/:eventId/ticket-types` | Event owner Organizer                            | Ticket tier create।                                                   |
| `PATCH`  | `/ticket-types/:ticketTypeId`   | Event owner Organizer                            | Name/description/price/sales window update; inventory rules validate। |
| `DELETE` | `/ticket-types/:ticketTypeId`   | Event owner Organizer                            | কোনো reserved/sold ticket না থাকলে delete; অন্যথায় deactivate।         |

### 8.4 Booking, Payment ও Ticket APIs

| Method | Endpoint                      | Access                                    | কাজ                                                                                             |
| ------ | ----------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `POST` | `/bookings/checkout`          | Attendee                                  | Ticket quantities validate, inventory hold, booking/payment create, Stripe Checkout URL return। |
| `GET`  | `/bookings/me`                | Attendee                                  | নিজের booking history, filters, pagination।                                                     |
| `GET`  | `/bookings/:bookingId`        | Buyer/owner Organizer/Admin অনুযায়ী scoped | Booking details ও payment status।                                                               |
| `POST` | `/bookings/:bookingId/cancel` | Booking owner; policy অনুমতি দিলে          | Cancel/refund policy apply; direct status update নয়।                                            |
| `GET`  | `/payments/me`                | Attendee                                  | নিজের payments/history।                                                                         |
| `GET`  | `/tickets/me`                 | Attendee                                  | নিজের issued tickets ও status।                                                                  |
| `GET`  | `/events/:eventId/tickets`    | Event owner Organizer/Admin               | Event-এর issued tickets list; sensitive data minimize।                                          |
| `POST` | `/events/:eventId/check-in`   | Event owner Organizer                     | QR/ticket code verify করে একবার check-in।                                                       |

### 8.5 Dashboard ও Admin APIs

| Method  | Endpoint                            | Access                      | কাজ                                                                                                          |
| ------- | ----------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET`   | `/dashboard/me`                     | Authenticated               | Current role অনুযায়ী dashboard data।                                                                          |
| `GET`   | `/admin/users`                      | Admin                       | Search/filter/sort/paginate all users।                                                                       |
| `PATCH` | `/admin/users/:userId/role`         | Admin                       | Role change; audit log + protection।                                                                         |
| `PATCH` | `/admin/users/:userId/status`       | Admin                       | Block/unblock; blocked user-এর sessions invalidate/reject।                                                   |
| `GET`   | `/admin/events`                     | Admin                       | All events, moderation view।                                                                                 |
| `GET`   | `/admin/bookings`                   | Admin                       | All bookings, status filters।                                                                                |
| `GET`   | `/admin/payments`                   | Admin                       | All payments ও Stripe references/status।                                                                     |
| `POST`  | `/admin/bookings/:bookingId/refund` | Admin                       | Eligible `PAYMENT_REVIEW` booking-এর full refund initiate; webhook confirmed না হওয়া পর্যন্ত `REFUND_PENDING`। |
| `GET`   | `/health`                           | Public/basic                | Liveness।                                                                                                    |
| `GET`   | `/health/ready`                     | Internal/optional protected | DB connectivity/readiness।                                                                                   |

`POST /admin/bookings/:bookingId/refund` request body `{ reason: string }`; এটি full-refund-only MVP action এবং শুধু Admin ব্যবহার করবে। At minimum `PAYMENT_REVIEW` + Payment `SUCCEEDED` state eligible। Success-এ Booking ও Payment `REFUND_PENDING` হবে এবং response `data: { bookingId, bookingStatus: "REFUND_PENDING", paymentStatus: "REFUND_PENDING" }` ফেরত দেবে। Verified Stripe refund webhook ছাড়া `REFUNDED` mark করা যাবে না। Duplicate request/refund webhook idempotent হতে হবে; actor, reason ও transition `AuditLog`-এ থাকবে।

Organizer dashboard-এর event/revenue query অবশ্যই `event.organizerId = currentUser.id` scope করবে। Attendee অন্য user-এর booking বা ticket দেখতে পারবে না।

---

## 9. Search, Filter, Sort ও Pagination Contract

`GET /events`-এর query parameters:

```text
?search=music
&city=Dhaka
&category=concert
&from=2026-12-24T00:00:00.000Z
&to=2027-01-31T23:59:59.999Z
&sortBy=startsAt
&sortOrder=asc
&page=1
&pageSize=12
```

Implementation rules:

1. Query schema Zod দিয়ে validate করবে। Invalid date, negative page, unknown sort field reject হবে।
   - `category` optional filter; থাকলে Event create/update-এর একই category allowlist দিয়ে validate হবে এবং stored `Event.category`-এর সঙ্গে exact match করবে। Invalid category `400 VALIDATION_ERROR` দেবে; silently ignore করা যাবে না।
2. `pageSize` default 12; maximum 50। Admin listing-এও bounded maximum থাকবে।
3. `sortBy` allowlist হবে, যেমন `startsAt`, `createdAt`, `price`; user-supplied arbitrary database field pass করা যাবে না।
4. Sort stable করতে secondary `id`/`createdAt` sort থাকবে।
5. Public response-এ শুধু `PUBLISHED` এবং sales/public visibility-তে থাকা event expose হবে।
6. Search/filter Prisma query builder দিয়ে হবে। User string SQL fragment হিসেবে concatenate করা যাবে না।
7. Standard envelope অনুসারে response-এ current page-এর item array `data`-তে থাকবে; pagination `meta`-তে `page`, `pageSize`, `totalItems`, `totalPages` থাকবে। `data.items` নামে দ্বিতীয় wrapper ব্যবহার করা যাবে না।
8. Data query ও count একই logical filter ব্যবহার করবে; optional transaction snapshot ব্যবহার করা যায়।
9. Organizer/admin listing-এ role অনুযায়ী query scope হবে।

---

## 10. Authentication, JWT ও Google Login Design

### 10.1 Email/password registration

1. Request body Zod validate: name, normalized email, password, optional confirmation only if required।
2. Email lowercase/trim করে unique constraint check; race condition হলে Prisma unique error map করে `409`।
3. Password asynchronous `bcrypt.hash(password, configuredCost)` দিয়ে hash করতে হবে; plaintext কখনো store/log করা যাবে না।
4. User create হবে `role=ATTENDEE`, `status=ACTIVE`। Client-sent role ignore/reject করতে হবে।
5. User data response-এ password hash বাদ দিতে হবে।

### 10.2 Email/password login

1. Email/password verify; error message generic রাখতে হবে — account আছে কি না বা password mismatch আলাদা করে leak করা যাবে না।
2. `status=BLOCKED` account login করতে পারবে না।
3. Access JWT short-lived হবে; payload-এ minimal `sub/userId`, `jti`, প্রয়োজনীয় issuer/audience থাকবে। Authorization role JWT claim থেকে একমাত্র source হিসেবে বিশ্বাস করা যাবে না।
4. Refresh JWT `HttpOnly` cookie-তে যাবে; database-এ raw token নয়, SHA-256 hash store হবে।
5. Refresh rotate হবে; পুরোনো token revoke, replacement link/family record তৈরি হবে। Reuse detect হলে ওই family revoke করা হবে।
6. Logout-এ refresh token revoke এবং cookie clear করতে হবে।

### 10.3 Token storage decision — README-তে লিখতে হবে

- Access token frontend memory/state-এ রাখবে; `localStorage`/`sessionStorage`-এ দীর্ঘমেয়াদে রাখা হবে না, কারণ XSS হলে persistent token চুরি হওয়ার ঝুঁকি থাকে।
- Refresh token backend-set `HttpOnly`, `Secure` (production), `SameSite` cookie-তে থাকবে; JavaScript দিয়ে পড়া যাবে না।
- Cookie-based refresh/logout endpoint-এ CSRF protection/origin check প্রয়োজন।
- Frontend reload-এর পরে refresh endpoint call করে access token পুনরায় পাবে; তারপর `/auth/me` দিয়ে session restore করবে।
- Private API-তে `Authorization: Bearer <accessToken>` যাচাই হবে।
- প্রতিটি authenticated request-এ user-এর বর্তমান `status` database থেকে validate হবে, যাতে blocked user পুরোনো JWT দিয়ে API access করতে না পারে।

### 10.4 Google login

1. Frontend Google Identity flow থেকে `POST /auth/google`-এ `{ idToken: string }` body দিয়ে ID token পাঠাবে; এই property name canonical API contract।
2. `google-auth-library` দিয়ে token signature, audience (`GOOGLE_CLIENT_ID`), issuer ও expiry verify করতে হবে।
3. Google profile-এর `email_verified` true না হলে reject।
4. `providerAccountId`-কে Google `sub` দিয়ে `OAuthAccount`-এ unique link করতে হবে।
5. একই email-এ আগে password account থাকলে verified-email linking policy স্পষ্টভাবে enforce করতে হবে; silently unsafe account merge করা যাবে না।
6. Google login-এও same access/refresh session policy চলবে।
7. Google user-এর client পাঠানো role/avatar/name কে authorization source হিসেবে বিশ্বাস করা যাবে না।

### 10.5 Middleware execution order

```text
Request
  → requestId / security headers / CORS / rate limit
  → JSON parser (Stripe webhook raw route-এর জন্য ব্যতিক্রম)
  → authenticate (private routes only)
  → authorize(ATTENDEE | ORGANIZER | ADMIN)
  → validate(body / params / query)
  → controller
  → service (business rules + ownership)
  → repository / Prisma
  → response
  → global error handler
```

Admin role middleware শুধুই role gate; service-level ownership এবং entity state policy তারপরও enforce হবে।

---

## 11. Event ও Ticket Type CRUD — Ownership + Business Rules

### 11.1 Event create/read/update/delete

- Organizer নিজের `organizerId` server session থেকে পাবে; request body থেকে নেবে না।
- Event create-এ `category` required; request body-তে `organizerId`, `status` বা `slug` গ্রহণ/বিশ্বাস করা যাবে না। Status default `DRAFT`, slug server generate করবে।
- Event update-এ `category` optional; দেওয়া হলে create-এর একই lowercase normalization ও allowlist validation চলবে; omitted হলে আগের value অপরিবর্তিত থাকবে।
- Event creation default `DRAFT` হবে। Publish করার আগে title, description, location, date/time, at least one active ticket type, sales window ও quantity validate করতে হবে।
- `startsAt < endsAt` এবং valid timezone থাকতে হবে। Event শুরু হয়ে গেলে arbitrary date backdate/update reject হবে বা explicit policy লাগবে।
- Organizer event update করতে পারবে কেবল নিজের event; query-তে `id + organizerId` scope থাকবে।
- Event public endpoint শুধু `PUBLISHED` event দেখাবে।
- Ticket sold/reserved থাকলে event hard-delete নয়; cancellation workflow ব্যবহার করতে হবে।
- Published event-এর গুরুত্বপূর্ণ field/price change হলে existing booking snapshot পরিবর্তন করা যাবে না।
- Admin moderation action audit log-এ থাকবে।

### 11.2 Ticket Type CRUD

- Ticket Type অবশ্যই একটি Event-এর অধীনে থাকবে। Event ownership verify না করে create/update/delete করা যাবে না।
- `priceAmount >= 0`, valid currency, `totalQuantity >= reservedQuantity + soldQuantity` enforce করতে হবে।
- ইতিমধ্যে reserved/sold inventory-এর নিচে total quantity নামানো যাবে না।
- `salesStartAt <= salesEndAt` এবং event-এর সীমার সঙ্গে সামঞ্জস্য validate করতে হবে।
- Ticket type-এ reservation/sale হয়ে গেলে hard delete নয়; `isActive=false` করে new purchase বন্ধ করতে হবে। Existing paid ticket valid থাকবে।
- BookingItem-এ ticket name ও price snapshot থাকবে; পরের price edit পুরোনো booking-কে পরিবর্তন করবে না।

### 11.3 CRUD acceptance

- Create: valid event ও ticket tier তৈরি হয়।
- Read: public user শুধু published event দেখে; organizer নিজের draft/published event দেখে।
- Update: owner update করতে পারে; অন্য organizer `403` বা non-disclosing `404` পায়।
- Delete: safe record hard-delete; historical dependency থাকলে reject/deactivate/cancel policy প্রয়োগ।
- Client এবং server validation পৃথকভাবে test করা হবে।

---

## 12. Booking ও No-Overselling Design

এটি project-এর সবচেয়ে গুরুত্বপূর্ণ business rule। শুধু booking count পড়ে পরে update করলে concurrent request-এ overselling হতে পারে। PostgreSQL atomic conditional update এবং Prisma transaction ব্যবহার করতে হবে।

### 12.1 Booking request contract

`POST /api/v1/bookings/checkout`

```json
{
  "items": [{ "ticketTypeId": "ticket-type-id", "quantity": 2 }]
}
```

Request-এ `price`, `totalAmount`, `buyerId`, `organizerId`, `paymentStatus` গ্রহণ করা যাবে না। Server DB থেকে price/currency/event status/available inventory নেবে।

Headers:

```text
Authorization: Bearer <access-token>
Idempotency-Key: <unique-client-generated-value>
```

Successful response হবে `ApiResponse<CreateCheckoutResponse>` এবং `data` shape exact:

```ts
interface CreateCheckoutResponse {
  bookingId: string;
  bookingCode: string;
  checkoutUrl: string;
}
```

Browser-এ `checkoutSessionId` ফেরত দেওয়া বাধ্যতামূলক নয়; client `checkoutUrl`-এ redirect করবে। একই idempotency key ও একই payload retry হলে existing booking/session result ফেরত দেবে; একই key-তে ভিন্ন payload এলে conflict দেবে।

### 12.2 Reservation transaction

Service-এর logical sequence:

1. Authenticated user `ATTENDEE` কি না, account active কি না যাচাই।
2. Duplicate item/ticketType id combine অথবা reject; total item quantity ও per-booking maximum validate।
3. সব ticket type একই event-এর কি না, event `PUBLISHED` কি না, sales window active কি না, ticket type active কি না যাচাই।
4. Ticket type-এর current DB price/currency load করে total calculate; client-provided amount ব্যবহার নয়।
5. Database transaction শুরু। Multiple ticket type হলে stable sorted ID order-এ update করবে, যাতে lock/deadlock risk কমে।
6. প্রতিটি ticket type-এর জন্য atomic conditional update:
   - where: `id = ticketTypeId AND availableQuantity >= requestedQuantity AND isActive = true`
   - data: `availableQuantity decrement`, `reservedQuantity increment`
   - affected row count `1` না হলে পুরো transaction rollback এবং `409 SOLD_OUT`/`INSUFFICIENT_INVENTORY`।
7. একই transaction-এ `Booking(PENDING_PAYMENT)` ও price snapshot-সহ `BookingItem` তৈরি।
8. `buyerId + idempotencyKey` unique policy দিয়ে repeated request duplicate booking তৈরি করতে পারবে না।
9. Transaction commit-এর পরে Stripe Checkout Session create হবে। External network call DB transaction-এর ভিতরে নয়।

Prisma `$transaction` isolation level এবং PostgreSQL conditional update/constraint ব্যবহার করতে হবে। Serialization conflict (`P2034` বা সংশ্লিষ্ট transient conflict) হলে সীমিত retry/backoff policy থাকবে।

### 12.3 Stripe session creation failure

- Stripe API call fail/timeout হলে booking যেন permanent inventory hold না রাখে।
- Service transaction-এ booking state compare-and-set করে `CANCELLED`/`EXPIRED` করবে এবং reserved inventory release করবে।
- Release operation idempotent হতে হবে; একই booking একাধিক বার release হলে inventory double-increment হওয়া যাবে না।
- Timeout-এর ক্ষেত্রে Stripe session create হয়েছিল কি না uncertain হতে পারে; Stripe idempotency key দিয়ে safe retry/reconcile করতে হবে।

### 12.4 Booking state machine

```text
PENDING_PAYMENT
  ├── verified payment success + hold/inventory valid ──> CONFIRMED
  ├── Checkout Session expired / hold timeout ──> EXPIRED (release inventory)
  └── definitive payment failure ──> CANCELLED (release inventory)

EXPIRED or CANCELLED
  └── late verified payment success after inventory release
      └──> PAYMENT_REVIEW (no ticket issue; no inventory mutation)

PAYMENT_REVIEW
  └── Admin-approved refund initiation ──> REFUND_PENDING
      └── verified Stripe refund confirmation ──> REFUNDED

CONFIRMED
  ├── event/check-in lifecycle ──> COMPLETED
  └── valid cancellation policy ──> REFUND_PENDING ──> REFUNDED
```

- Browser success URL hit হলেই booking `CONFIRMED` হবে না।
- Attendee নিজের booking cancel করতে পারলেও অন্যের booking নয়।
- Organizer অন্য Organizer-এর booking update করতে পারবে না।
- Organizer/Admin manual endpoint দিয়ে `CONFIRMED` mark করতে পারবে না; payment success webhook-ই confirmation source।

### 12.5 Hold expiry cleanup

- `holdExpiresAt`-সহ pending booking record থাকবে।
- Stripe `checkout.session.expired` webhook দ্রুত release করবে।
- Backup scheduled job expired pending booking খুঁজে Stripe session status/reconciliation verify করবে; তারপর only compare-and-set state transition করে inventory release করবে।
- `booking.status=PENDING_PAYMENT` check ছাড়া release operation চালানো যাবে না।
- Late successful payment যদি inventory release হওয়ার পরে আসে, ticket issue করে oversell করা যাবে না; `PAYMENT_REVIEW` এবং refund/ops handling হবে।

---

## 13. Stripe Checkout — Test/Sandbox Integration

### 13.1 Integration choice

**Stripe Checkout Session (hosted checkout)** ব্যবহার করা হবে। Browser-এ card data collect/store করা হবে না; backend Checkout Session create করে Stripe-hosted URL client-কে দেবে। Hiring assessment-এর জন্য Stripe Test Mode/test keys ব্যবহার হবে।

### 13.2 Stripe module design

- `stripe.client.ts`: environment validated Stripe SDK singleton।
- `stripe.gateway.ts`: create/retrieve/expire/refund Checkout Session abstraction।
- `payment.service.ts`: application payment state এবং booking integration।
- `stripe.webhook.service.ts`: verified event-এর business processing।
- `stripe.webhook.controller.ts`: raw request/signature যাচাই করে service call।
- `payment.repository.ts`: Payment/WebhookEvent Prisma persistence।

### 13.3 Checkout Session create rules

1. Booking এবং BookingItem DB-তে create ও inventory reserve করার পরে Checkout Session create হবে।
2. Line items, amount, currency server-এর authoritative BookingItem snapshot থেকে বানাতে হবে। Client amount কখনো Stripe-এ pass করা যাবে না।
3. `mode=payment`, appropriate `success_url`, `cancel_url`, `client_reference_id` এবং minimal metadata (`bookingId`, internal payment id) দিতে হবে। Metadata-তে password/PII/secret পাঠানো যাবে না।
4. Stripe request-এ deterministic `Idempotency-Key` ব্যবহার করতে হবে, যাতে network retry-তে duplicate charge/session না হয়।
5. Stripe returned Session ID ও URL database-এ সংরক্ষণ করে client-কে URL return করতে হবে।
6. Client শুধু URL-তে redirect করবে; payment confirmed বলে নিজে state update করবে না।
7. Session creation failure/uncertain response হলে reservation release/reconciliation policy কার্যকর হবে।

### 13.4 Webhook endpoint এবং raw body

`POST /api/v1/webhooks/stripe`

**গুরুত্বপূর্ণ:** Webhook route-এ `express.json()` body parser-এর আগে raw body দিয়ে Stripe signature যাচাই করতে হবে। Raw bytes ছাড়া signature verification fail হতে পারে। Route registration order plan-এর বাধ্যতামূলক বিষয়:

```text
1. app security/CORS basics
2. POST /api/v1/webhooks/stripe → express.raw({ type: "application/json" })
   → stripe.webhooks.constructEvent(rawBody, signature, endpointSecret)
3. Remaining API routes → express.json()
4. 404 + global error handler
```

Webhook rules:

- `Stripe-Signature` header ও `STRIPE_WEBHOOK_SECRET` দিয়ে signature verify। Invalid signature → `400`।
- Event-এর `livemode` current configured mode-এর সঙ্গে match করতে হবে।
- `StripeWebhookEvent.stripeEventId` unique; একই event retry হলে দ্বিতীয়বার booking/ticket/payment mutation হবে না।
- Event processing এবং database state mutation transactionally design করতে হবে। Transaction fail হলে event processed হিসেবে mark হবে না, যাতে Stripe retry করতে পারে।
- Webhook response দ্রুত `2xx` দেবে; email/QR rendering-এর মতো slow side effect পরে queue/job/outbox থেকে করা ভালো।

### 13.5 Minimum webhook events

| Stripe event                               | Server action                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout.session.completed`               | Session `payment_status=paid` হলে amount/currency/booking/session match verify; payment `SUCCEEDED`; booking `CONFIRMED`; reserved → sold inventory; issued tickets তৈরি। |
| `checkout.session.async_payment_succeeded` | Delayed payment accepted হলে একই verified fulfillment path।                                                                                                               |
| `checkout.session.async_payment_failed`    | Pending payment failed; booking state ও hold policy update; inventory release only when safe।                                                                             |
| `checkout.session.expired`                 | Pending booking compare-and-set করে expire; reserved inventory release।                                                                                                   |
| `payment_intent.payment_failed`            | Payment attempt failed info sync; booking retry/expiry policy অনুসরণ।                                                                                                      |
| `charge.refunded`                          | Refund status reconcile; booking/ticket cancellation policy sync।                                                                                                         |

Card-only test checkout দিয়ে initial demo scope ছোট রাখা যেতে পারে; তবুও webhook handler-এ event type explicit allowlist থাকতে হবে। Unknown event ignore করে `2xx` দিতে হবে; unsupported event-এর জন্য booking state mutate করা যাবে না।

### 13.6 Webhook success-এ বাধ্যতামূলক checks

- Stripe signature valid।
- Event object expected Checkout Session।
- `session.id` DB-তে থাকা session id-এর সঙ্গে match।
- Booking ID metadata ও `client_reference_id` internal booking-এর সঙ্গে match।
- `payment_status === "paid"` (শুধু completed redirect যথেষ্ট নয়)।
- `amount_total` expected booking total এবং currency expected currency-এর সঙ্গে match।
- Stripe `livemode` environment mode-এর সঙ্গে match।
- Payment/Booking current state allowed transition কি না।
- Duplicate event/duplicate success হলে duplicate ticket issue হবে না।

### 13.7 Payment confirmation atomic transaction

একটি verified success event process করার সময়:

1. Unique `stripeEventId` event claim/insert; duplicate বা already processed event হলে mutation ছাড়া idempotent response।
2. Payment, Booking ও সংশ্লিষ্ট TicketType transaction-এর মধ্যে load/lock/update করতে হবে।
3. Checkout Session ID, booking metadata, amount, currency এবং Stripe test/live mode database record-এর সঙ্গে match করতে হবে। Mismatch হলে automatic fulfillment নয়; review reason ও audit record রাখতে হবে।
4. Gateway-তে payment সত্যিই successful হলে Payment `SUCCEEDED` persist করা যাবে; Booking fulfillment আলাদাভাবে নির্ধারণ করতে হবে।
5. Booking এখনও `PENDING_PAYMENT`, hold unexpired এবং reservation accounting valid হলে Booking `CONFIRMED`; reserved decrement, sold increment এবং unique `IssuedTicket` creation একই transaction-এ হবে।
6. Booking `EXPIRED`/`CANCELLED` এবং inventory ইতোমধ্যে release হলে Booking `PAYMENT_REVIEW`; `paymentReviewReason=LATE_PAYMENT_AFTER_RELEASE`, `paymentReviewAt=now`; Payment `SUCCEEDED` থাকতে পারে, কিন্তু ticket issue বা inventory mutation হবে না।
7. Admin review-এর পর refund initiate করলে Booking `REFUND_PENDING`; Stripe refund completion verified webhook দিয়ে নিশ্চিত না হওয়া পর্যন্ত `REFUNDED` করা যাবে না।
8. Review/refund action `AuditLog`-এ actor, action, entity ও reason সহ record করতে হবে।
9. Webhook event `PROCESSED` mark; DB transaction commit-এর পর email/notification dispatch করতে হবে।

**Late-payment safety:** `PAYMENT_REVIEW` fulfilled booking নয়। নতুন atomic inventory reservation ছাড়া কোনোভাবেই booking `CONFIRMED` বা ticket issue করা যাবে না। এই hiring scope-এ Admin-reviewed refund-ই default resolution; automatic re-reservation বাধ্যতামূলক নয়।

### 13.8 Frontend success/cancel URL

- Success URL হবে `${FRONTEND_URL}/checkout/success?bookingId=${booking.id}&session_id={CHECKOUT_SESSION_ID}`; Cancel URL হবে `${FRONTEND_URL}/checkout/cancel?bookingId=${booking.id}`।
- `bookingId` authenticated booking lookup reference; API ownership enforce করবে। `session_id` optional diagnostic/reference only, payment proof নয়। Client `GET /bookings/:bookingId` দিয়ে status fetch করবে।
- Success redirect নিজে payment proof নয়। Backend webhook processing complete না হওয়া পর্যন্ত UI `Payment processing` দেখাতে পারে।
- Cancel URL-এ ফিরে এলে booking pending থাকতে পারে; cancellation/expiry webhook বা cleanup job inventory release করবে।
- Client request দিয়ে Stripe payment status fake করা যাবে না।

### 13.9 Stripe test verification checklist

- Stripe Test Mode keys দিয়ে Checkout Session create হয়।
- Stripe CLI দিয়ে webhook local endpoint-এ forward হয়।
- Successful test payment webhook দিয়ে booking confirm হয়।
- Failed/cancelled/expired session inventory release করে।
- Invalid signature reject হয়।
- Duplicate webhook duplicate issued ticket তৈরি করে না।
- Client success URL না খুললেও webhook payment confirm করে।
- Client success URL manually open করলেও payment paid হয় না।
- Price tampering, currency tampering বা অন্য booking-এর Session ID ব্যবহার reject হয়।

---

## 14. Ticket Issuance ও Check-in

এটি Event Ticket project-এর practical feature; ticket issue হবে কেবল verified payment confirmation transaction-এ।

1. `IssuedTicket` প্রতি unit ticket-এর জন্য একটি record হবে; 3 tickets কিনলে 3টি unique ticket।
2. Ticket code cryptographically random হবে; sequential ID, email বা guessable value QR-এ ব্যবহার করা যাবে না।
3. QR payload-এ internal DB ID-এর বদলে random ticket code/secure verification URL থাকবে।
4. `GET /tickets/me` শুধু current owner-এর tickets দেবে।
5. Organizer check-in request করলে event ownership, ticket event match এবং ticket status `ACTIVE` validate হবে।
6. Check-in operation atomic compare-and-set হবে: একবার `USED` হলে দ্বিতীয় scan reject।
7. Ticket transferred feature MVP-তে থাকবে না; transfer support না করলে owner ID immutable থাকবে।
8. Ticket QR image on-demand generate করা যেতে পারে; QR binary DB-তে রাখা বাধ্যতামূলক নয়।

---

## 15. Role-wise Dashboards — Real Database Statistics

Dashboard mock/static count ব্যবহার করবে না। প্রতিটি role-specific query database aggregate/groupBy/count থেকে আসবে।

### 15.1 Attendee dashboard

- Total bookings।
- Confirmed/paid bookings।
- Upcoming events/tickets count।
- Recent booking history।
- Payment status summary।

### 15.2 Organizer dashboard

- নিজের total events, published, draft, cancelled counts।
- নিজের event-গুলোর total sold tickets।
- Pending payment reservation count (প্রয়োজনে hold count)।
- Confirmed booking count।
- Gross captured payment/revenue — শুধু `SUCCEEDED` payment, organizer-এর own events scope।
- Upcoming events এবং recent bookings।

### 15.3 Admin dashboard

- Total/active/blocked users এবং role distribution।
- Total/published/cancelled events।
- Total booking এবং status-wise count।
- Total successful payments, refunds এবং net/gross summary (clearly labelled)।
- Recent payments ও recent account actions।

**Dashboard correctness:** Pending payment revenue হিসেবে count হবে না। Refund বাদ না দিলে gross ও net-এর label আলাদা রাখতে হবে। Currency mixed হলে total এক মুদ্রায় যোগ করা যাবে না; currency-wise breakdown দেখাতে হবে। Sensitive user/payment details minimize করতে হবে।

---

## 16. Admin User Management ও Moderation

### 16.1 Admin capabilities

- All users list; search by name/email; role/status filter; pagination/sort।
- User detail দেখার সময় প্রয়োজনীয় public fields only।
- Role change: `ATTENDEE ↔ ORGANIZER` এবং controlled policy; `ADMIN` promotion/demotion highly restricted।
- User block/unblock; blocked user-এর access JWT database status check-এ reject হবে এবং refresh token family revoke হবে।
- নিজের account self-block/self-demote করা যাবে না, অথবা explicit safety confirmation/policy থাকবে।
- Last active Admin-কে block/demote করা যাবে না।
- Admin role/status change-এর আগে ও পরে audit metadata write হবে।
- User deletion-এর বদলে block/deactivate preferred; financial/history references থাকা account hard-delete নয়।

### 16.2 Authorization requirements

- `GET /admin/*` সব route-এ `authenticate + authorize(ADMIN)`।
- Role/status mutation service-এ target account ও actor policy verify করতে হবে।
- Client request-এ পাঠানো role/status enum validation করলেও actor permission ছাড়া mutation হবে না।
- Organizer route-এ `authorize(ORGANIZER)` যথেষ্ট নয়; target event-এর `organizerId`-ও match করতে হবে।

---

## 17. Error Handling ও Response Standard

Reference project-এর centralized `ApiError`, `ApiResponse`, async handler ও global error handler-এর approach অনুসরণ করতে হবে।

Recommended shape:

```json
{
  "success": true,
  "message": "Events fetched successfully",
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 12,
    "totalItems": 0,
    "totalPages": 0
  }
}
```

Error shape:

```json
{
  "success": false,
  "message": "Not enough tickets available",
  "code": "INSUFFICIENT_INVENTORY",
  "requestId": "request-id"
}
```

Status convention:

| HTTP  | ব্যবহার                                                                                                     |
| ----- | ---------------------------------------------------------------------------------------------------------- |
| `200` | Successful read/update/action।                                                                             |
| `201` | Record created।                                                                                            |
| `400` | Invalid body/params/query।                                                                                 |
| `401` | Missing/invalid/expired auth।                                                                              |
| `403` | Authenticated but unauthorized role/action।                                                                |
| `404` | Resource not found বা ownership policy অনুযায়ী non-disclosing not found।                                    |
| `409` | Duplicate, sold out, invalid state transition, idempotency conflict।                                       |
| `422` | Valid shape but business rule failed (project convention অনুযায়ী 400/409-ও হতে পারে; consistent রাখতে হবে)। |
| `429` | Rate limit।                                                                                                |
| `500` | Unexpected server error; client-কে stack trace নয়।                                                         |
| `503` | Required downstream dependency unavailable, যেখানে উপযুক্ত।                                                  |

Prisma known error (unique/FK/transaction conflict) এবং Stripe SDK error explicit map করতে হবে। Secret, SQL query, Stripe key, token বা raw internal error client-এ expose করা যাবে না।

HTTP status policy: malformed request/Zod validation `400 VALIDATION_ERROR`; unauthenticated বা blocked `401`; forbidden `403`; missing/non-disclosed resource `404`; inventory/state/idempotency conflict `409`; syntactically valid request কিন্তু domain rule violation `422`; rate limit `429`; unexpected failure `500`। Client এই codes অনুযায়ী form/action state দেখাবে; `409` বা `422`-এ blind retry করবে না।
---

## 18. Security & Reliability Checklist

1. **Password:** bcrypt async hashing; password length/complexity policy; never log password।
2. **JWT:** strong random secrets, short access expiry, refresh rotation/revocation, issuer/audience/algorithm validation।
3. **Blocked account:** every private request/current user status check; blocked account refresh denied।
4. **Role/ownership:** role middleware + service/repository ownership; client-side UI check security নয়।
5. **Google:** audience/signature/issuer/expiry/email_verified validate।
6. **Validation:** Zod body/params/query; unknown sensitive fields reject/strip।
7. **Rate limit:** login/register/Google/refresh/checkout/forgot-password এবং public listing।
8. **HTTP:** Helmet, HTTPS, strict CORS origin, request body size limit, trust proxy only when correctly configured।
9. **Cookies:** HttpOnly, Secure production, SameSite policy, CSRF protection for cookie-authenticated state-changing routes।
10. **Stripe:** raw-body signature verification, test/live mode separation, idempotency, amount/currency matching, webhook replay safety।
11. **Inventory:** conditional atomic update, transaction, DB check constraints, one-time release, race tests।
12. **Data privacy:** logs-এ token, password, card/PII, full webhook secrets থাকবে না। Card data নিজে store করা যাবে না।
13. **Admin:** last-admin protection, self-block safeguards, audit log।
14. **Error:** generic auth failures, no stack traces in production।
15. **Database:** FK/index/unique/check constraints; backup/migration plan।
16. **Idempotency:** checkout request, Stripe API request, webhook event এবং ticket issuance duplicate-safe।
17. **Secrets:** `.env` commit নয়; production secret manager/hosting config।
18. **Logging:** structured logs, requestId, payment/booking identifiers; secret redaction।

---

## 19. Implementation Phases — Full Sequence

প্রতিটি phase-এর শেষে checklist পূরণ না হলে পরের phase শুরু করা যাবে না। `NEW/UPDATE` path phase অনুযায়ী implementation-এর সময় final করা যাবে; architecture change হলে এই document update করতে হবে।

### Phase 0 — Requirement Lock & Backend Design

**কাজ:**

- Role matrix, allowed actions, event/booking/payment state machine final।
- Currency ও pricing representation (minor unit) final।
- Ticket quantity cap, booking hold duration, cancellation/refund policy নির্ধারণ।
- Event publish/edit/delete rules নির্ধারণ।
- ERD, API endpoint map এবং sequence diagram তৈরি।
- Stripe Test Mode-only assessment scope lock; real payment live activation scope-এর বাইরে।

**Deliverables:** `docs/ERD.md`, `docs/API-CONTRACT.md`, `docs/BOOKING-PAYMENT-FLOW.md`, updated phase plan।

**Acceptance:** তিন role-এর permissions এবং সব booking/payment status transition documented ও conflict-free।

### Phase 1 — Project Bootstrap & Configuration

**কাজ:**

- Server project initialize; TypeScript strict config।
- Express 5 bootstrap, `app.ts`, `server.ts` separation।
- `package.json` scripts, path alias/import strategy।
- `.env.example`, Zod env parser, `.gitignore`, ESLint/Prettier।
- Pino logger, requestId, health endpoint।
- CORS/Helmet/body size/rate-limit baseline।
- Standard `ApiError`, `ApiResponse`, `sendResponse`, `asyncHandler`, `globalErrorHandler`।

**Acceptance:** `npm run dev`, `npm run typecheck`, `npm run build` success; `/health` 200; invalid env startup fail; unknown route standard 404।

### Phase 2 — PostgreSQL + Prisma Setup

**কাজ:**

- Local PostgreSQL database create।
- Prisma datasource/generator configure; singleton `src/database/prisma.ts`।
- Initial schema: User, OAuthAccount, RefreshToken, Event, TicketType, Booking, BookingItem, Payment, IssuedTicket, StripeWebhookEvent, AuditLog।
- Enums, relations, indexes, unique constraints এবং delete policies।
- Inventory invariant check constraint SQL migration-এ add।
- Initial migration create/apply এবং Prisma generate।
- Seed script idempotent করা; test Admin/Organizer/Attendee এবং sample event/ticket data।

**Acceptance:** `prisma migrate dev`, `prisma generate`, seed কাজ করে; Prisma Studio-তে relations/constraints সঠিক; migration নতুন empty DB-তেও apply হয়।

### Phase 3 — Core Middleware & Error Infrastructure

**কাজ:**

- `authenticate.middleware.ts` — JWT verification + DB user/status lookup।
- `authorize.middleware.ts` — typed role allowlist।
- `validate.middleware.ts` — body/params/query Zod parsing।
- `rateLimit.middleware.ts`, `csrf.middleware.ts`, `notFound.middleware.ts`।
- Express request type extension (`req.user`)।
- Global route registration এবং error mapping।

**Acceptance:** Invalid token `401`; blocked user `401`; wrong role `403`; invalid body `400`; private route public access-এ blocked।

### Phase 4 — Authentication: Email & Password + JWT

**কাজ:**

- Auth repository/service/controller/routes/validation/interface।
- Register; role hardcoded `ATTENDEE`; bcrypt hash।
- Login; generic credential errors; access JWT।
- RefreshToken hash storage/family, rotation/reuse detection।
- HttpOnly refresh cookie; refresh/logout/me endpoints।
- CSRF/origin check refresh/logout অনুযায়ী।
- Blocked account login/refresh/private access test।

**Acceptance:** Register/login/refresh/logout/me complete; access token verify every private route; raw refresh token DB-তে নেই; blocked user old JWT ব্যবহার করতে পারে না।

### Phase 5 — Google Login + Account Linking

**কাজ:**

- Google ID token validation service।
- `OAuthAccount` upsert/link rules।
- Verified email requirement।
- Existing password account linking policy।
- New Google user default `ATTENDEE`; blocked account reject।
- Same access/refresh issuance pipeline reuse।

**Acceptance:** Valid Google token login করে; forged/expired/wrong-audience token reject; duplicate Google identity duplicate user তৈরি করে না; role escalation হয় না।

### Phase 6 — User Profile & Admin User Management

**কাজ:**

- `GET/PATCH /users/me` অথবা `/auth/me` profile contract।
- Admin users list, query/filter/sort/pagination।
- Admin role update এবং block/unblock।
- Last active Admin/self-protection policy।
- Blocked user-এর refresh token family revoke।
- Audit logs।

**Acceptance:** Attendee নিজের profile only update করতে পারে; non-admin user role/block route call করতে পারে না; Admin সব user দেখতে ও role/block change করতে পারে; final active Admin accidentally lockout হয় না।

### Phase 7 — Event Management CRUD

**কাজ:**

- Event repository/service/controller/routes/validation/interface।
- Create/update DTO-তে required/optional `category` contract এবং shared Zod validation।
- Organizer-owned event create/list/detail/update/delete।
- Draft/publish/cancel state transitions।
- Slug uniqueness এবং date/time validation।
- Public published event details endpoint।
- Ownership enforcement query-level।
- Historical booking থাকা event hard-delete prevention।

**Acceptance:** দুই organizer-এর cross-access tests; public শুধুই published event দেখে; event CRUD full; unsafe delete/cancel state properly handled।

### Phase 8 — Ticket Type CRUD & Inventory Rules

**কাজ:**

- TicketType module-এর repository/service/controller/routes/validation।
- Create/update/list/deactivate/delete policy; public listing-এ শুধু published event-এর active ও sales-window-valid tier।
- Organizer নিজের event-এর সব tier (inactive-সহ) দেখতে পারবে।
- Price integer minor units, 3-letter currency validation; একই Event-এর সব TicketType-এ একই currency enforce।
- Quantity invariant: `totalQuantity = availableQuantity + reservedQuantity + soldQuantity`; inventory counters client update করতে পারবে না।
- Sales window event start-এর পরে extend করা যাবে না; invalid window reject।
- Event owner ছাড়া ticket type change reject; ownership query-তেই enforce।
- Reserved/sold বা booking history থাকলে delete না করে deactivate; history না থাকলে hard delete।
- TicketType create/update/deactivate/delete audit log।
- Serializable transaction conflict safe error mapping; reusable Prisma error utility reuse।

**Acceptance:** TicketType CRUD full; historical BookingItem price/name snapshot অপরিবর্তিত থাকে; inventory negative/over-capacity হয় না; currency mismatch reject হয়।

### Phase 9 — Public Event Search / Filter / Sort / Pagination

**কাজ:**

- `GET /events` server-side search।
- City/category/date filters; available/sales-active filter optional।
- `GET /events` category filter, Event Prisma field, create/update schema, response type ও `(status, category, startsAt)` index একই canonical category value contract ব্যবহার করবে।
- Allowlisted sorting; deterministic sort; bounded pagination।
- Prisma query reusable builder; query count and list consistent।
- Public response-এ internal/private fields বাদ।

**Acceptance:** Query parameters validation; empty result; invalid sort; large page size; search/filter combination; server-side pagination tests।

### Phase 10 — Booking Core & Inventory Reservation

**কাজ:**

- Booking repository/service/controller/routes/validation/interface/policy।
- Buyer-owned booking creation ও history/detail।
- Server-side price calculation and snapshots।
- Idempotency-Key handling।
- Multi-ticket atomic inventory reservation transaction।
- Pending booking/booking items/payment attempt records।
- Booking state transition utilities।
- Booking cancel/expiry idempotent release service।

**Acceptance:** Inventory 0-এর নিচে যায় না; last ticket একাধিক concurrent buyer পায় না; duplicate request duplicate hold তৈরি করে না; অন্য user booking দেখতে/cancel করতে পারে না। Stripe এখনো না থাকলে phase-এর শেষে fake payment নয়—booking `PENDING_PAYMENT`-এ থাকবে।

### Phase 11 — Stripe Test Checkout Session Creation

**কাজ:**

- Stripe SDK client configuration।
- Stripe gateway abstraction।
- Booking-এর DB snapshot থেকে Checkout Session create।
- Stripe idempotency key।
- Checkout URL/session ID Payment record-এ save।
- Create-session failure/timeout compensation path।
- Success/cancel URL contract।
- Stripe Session expiry ও inventory hold expiry একই timestamp-এ align করা; retry-এর জন্য expiry timestamp deterministic রাখা।
- Persisted Checkout URL/session reference owner-only booking response-এ expose করা; raw Stripe Session ID/PaymentIntent ID expose নয়।

**Acceptance:** Test key দিয়ে Stripe hosted Checkout URL পাওয়া যায়; amount client-controlled নয়; checkout retry safe; definitive Stripe configuration/request failure হলে reservation cleanup হয়; ambiguous network failure একই Stripe idempotency key দিয়ে retry করা যায় এবং hold expiry পর্যন্ত safe থাকে।

### Phase 12 — Stripe Webhook Verification & Payment Confirmation

**কাজ:**

- Raw-body webhook route parser order fix।
- Signature verify এবং mode check।
- Event type allowlist ও event-id idempotency।
- Checkout Session, Booking, Payment, amount, currency verification।
- Successful paid event-এ atomic booking confirm + reserved-to-sold inventory transition।
- Ticket issuance same transaction-এ।
- Failed/expired/async event handling।
- Late payment/released inventory-এর `EXPIRED/CANCELLED → PAYMENT_REVIEW` path; review metadata, Admin refund initiation, refund webhook reconciliation ও audit trail।
- Stripe CLI local webhook testing।

**Acceptance:** Valid signature success; invalid signature reject; duplicate webhook duplicate ticket তৈরি করে না; success URL ছাড়া webhook confirm করে; forged success URL payment confirm করতে পারে না; amount mismatch reject/review।

### Phase 13 — Booking History, Tickets & Organizer Check-in

**কাজ:**

- Attendee history এবং payment status API।
- Issued ticket list/details।
- QR generation ও secure ticket code।
- Organizer event-scoped ticket validation/check-in।
- Double check-in prevention।
- Cancellation/refund policy-এর minimum implementation।

**Acceptance:** Attendee কেবল নিজের ticket দেখে; organizer শুধু নিজের event check-in করে; একই ticket দ্বিতীয়বার scan হলে conflict; unpaid booking-এ ticket নেই।

### Phase 14 — Role-wise Dashboards & Admin Payments

**কাজ:**

- `/dashboard/me` role-aware service।
- Attendee booking metrics।
- Organizer own-event counts/sales/revenue।
- Admin global user/event/booking/payment stats।
- Admin payment list/search/filter/status/date range/pagination; `minAmount`/`maxAmount` integer minor-unit bounds with reversed-range validation।
- `PAYMENT_REVIEW` booking detail এবং `POST /admin/bookings/:bookingId/refund` full-refund action; refund webhook না আসা পর্যন্ত status `REFUND_PENDING` থাকবে।
- Currency-wise totals এবং gross/refund/net label।
- Query performance এবং index review।

**Acceptance:** Dashboard সব সংখ্যা real DB query থেকে আসে; role data leak নেই; pending amount captured revenue হিসেবে count হয় না; currency mix incorrect sum হয় না।

### Phase 15 — Background Job, Notifications & Audit Completion

**কাজ:**

- Pending hold expiry cleanup worker।
- Stripe Session reconciliation/late webhook safety।
- Email receipt/booking confirmation (Resend বা Nodemailer, এক provider)।
- Optional event cancellation/refund notification।
- Critical admin/organizer actions audit log।
- Job idempotency, retry/backoff এবং graceful shutdown।

**Acceptance:** Expired reservation safe release; job duplicate run inventory double-release করে না; email provider down হলেও paid booking rollback হয় না; audit actor/action/entity stored হয়।

### Phase 15 Implementation Notes — Background Jobs, Notifications & Audit

- Added Prisma `NotificationOutbox` with unique logical `dedupeKey`, typed notification kind, recipient snapshot, JSON payload, attempts, availability/lease/last-attempt timestamps, sent timestamp and bounded error field. Added `stripeReconciledAt`, `stripeReconciliationAttempts` and `stripeReconciliationNextAt` to Payment for durable reconciliation checkpoints and exponential retry scheduling. Added immutable `eventTitleSnapshot` to BookingItem and persisted Stripe Checkout success/cancel URLs. Migrations: `20261223161000_phase15_notification_outbox_and_reconciliation` and `20261223200000_phase15_checkout_reconciliation_index` (the latter follows the migration that adds `checkout_creation_started_at`).
- Booking confirmation and verified full-refund webhook transitions enqueue email records inside the same database transaction as the payment/booking state transition. The outbox upsert makes repeated webhook/reconciliation paths enqueue one logical email only.
- Implemented one email provider: Resend REST API using Node's built-in `fetch`; no Nodemailer/SMTP and no new runtime package. Resend sends a stable `Idempotency-Key` derived from the outbox key. Retry budget is bounded to seven attempts. The worker stores the last attempt time and moves rows to `DEAD` after 23 hours without retrying, so it never automatically resends after Resend's 24-hour idempotency retention window; exhausted/expired rows require operator review.
- Added notification payload validation, HTML escaping, event-local timezone formatting, structured delivery logging and exponential retry. Provider failure never rolls back a confirmed booking or refund.
- Added a background worker scheduler with bounded polling/batch size, per-process non-overlap, isolated task failures and database compare-and-set leases for multi-instance outbox claims.
- Added pending hold expiry cleanup that skips payments with a Stripe Checkout Session or an ambiguous in-flight Session creation. Those records are resolved by the Stripe reconciliation worker first; inventory is not released while provider state is unknown.
- Added Stripe reconciliation for persisted Checkout Sessions and stale ambiguous Session creation. Existing Session IDs are retrieved; expired open Sessions are expired at Stripe before the verified webhook state machine releases inventory. Completed/expired Sessions are fed through the same transaction/idempotency/late-payment rules as verified webhook processing. Ambiguous creation is retried only inside a conservative 23-hour window using the original Payment-scoped Stripe idempotency key, first-attempt timestamp, persisted expiry/return URLs and immutable Event/ticket name snapshots. Idempotency-parameter conflicts remain ambiguous and never release inventory. After the retry window, no new Stripe Session is created: once the original hold expires, the booking moves transactionally to `PAYMENT_REVIEW`, reserved inventory is released, and an audit record is written so a late verified webhook can still reconcile the payment safely.
- Added transactional audit records for Organizer Event creation/update. Existing Event publish/cancel, TicketType create/update/delete, Admin role/status changes, refund initiation and webhook state transitions already write AuditLog records.
- Server startup starts the worker only when enabled. Graceful shutdown stops scheduling, waits for the active bounded worker cycle (four-minute drain ceiling), closes the HTTP server and disconnects Prisma.
- Added shared `backoff.util.ts` and `idempotency.util.ts` so Stripe and email workers use one bounded retry calculation and one conservative provider idempotency window.
- Added unit tests for outbox claiming/deduplication/retry, Resend idempotency, notification delivery, booking snapshot persistence, Stripe reconciliation/late-payment review and organizer Event audit behavior.
- Environment: configure `RESEND_API_KEY` and bare-email `EMAIL_FROM` together. Production with background jobs enabled requires both. Worker controls: `BACKGROUND_JOBS_ENABLED`, `JOB_POLL_INTERVAL_MS`, `JOB_BATCH_SIZE`, `JOB_STALE_LOCK_MINUTES`. No SMTP variables or second provider are used.

**Local verification required before accepting Phase 15:** run `npm ci`, `npm run prisma:generate`, `npm run prisma:migrate:dev` (or deploy the new migration through the normal migration workflow), `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test`, and `npm run build`. Verify Resend Test Mode/domain sending, provider timeout after acceptance (same idempotency key must not duplicate mail), worker restart during PROCESSING lease, multiple server instances claiming one outbox row, expired/open/complete Stripe Session reconciliation, missing webhook late-payment review, and graceful shutdown during a job. Do not mark Phase 15 verified until these checks pass.

---

### Phase 16 — Automated Tests, Security Review & Load/Race Tests

**Unit tests:**

- Password/JWT/token helper।
- Role policy এবং state transition।
- Amount calculation ও currency consistency।
- Booking validation এবং ownership policy।
- Inventory release/confirm idempotency।

**Integration/API tests:**

- Auth register/login/Google verification mock/refresh/logout।
- Organizer Event/TicketType CRUD।
- Public search/filter/sort/pagination।
- Attendee booking/history ownership।
- Admin list/role/block/payments/dashboard।
- Stripe webhook valid/invalid signature, duplicate event, success/failure/expired event।

**Concurrency tests:**

- Available 1 ticket, multiple parallel checkout request → successful reservation সর্বোচ্চ 1।
- Available N tickets, concurrent requested quantity sum inventory-এর বেশি → accepted quantity কখনো N ছাড়াবে না।
- একই webhook বহুবার → single payment transition এবং single set tickets।
- একই hold expiry job একাধিক worker/run → inventory একবারই release।

**Security test:**

- Attendee `ADMIN` role পাঠালে ignore/reject।
- Organizer A Organizer B-এর event update/delete করতে পারে না।
- Attendee A Attendee B-এর booking/ticket read/cancel করতে পারে না।
- Blocked user existing access JWT দিয়ে private API call করতে পারে না।
- Invalid Google audience/issuer token reject।
- Stripe signature invalid/amount mismatch/mode mismatch reject।
- SQL injection-like search/sort input safe।
- Rate limit works।

**Acceptance:** Unit/integration/security test green; race tests pass; typecheck/build/lint green; critical route-এর test coverage adequate।

### Phase 17 — Production Deployment & Operations

**কাজ:**

- PostgreSQL hosted instance create; connection pooling/migration direct URL strategy provider অনুযায়ী configure।
- Server deploy (Render/Railway/Fly.io/other compatible Node host)।
- Production env vars configure।
- `npm run build`; `prisma migrate deploy`; production start।
- `/health` ও readiness/DB check configure।
- CORS production Next.js frontend domain-এ restrict।
- Stripe Test Mode webhook endpoint Dashboard-এ configure; exact endpoint secret env-এ set।
- HTTPS/proxy/cookie settings validate।
- Logs/error monitoring; DB backup strategy।
- Graceful shutdown এবং process restart behaviour।

**Acceptance:** Live server URL reachable; health endpoint success; production DB migration safe; frontend থেকে CORS/refresh cookie কাজ করে; Stripe test webhook live server-এ পৌঁছে; server restart/reload-এ data/session persistence break করে না।

### Phase 18 — README, Demo Data & Submission Preparation

**README-তে বাধ্যতামূলক:**

- Problem statement ও project overview।
- Roles এবং role-wise permissions।
- Features ও booking/payment workflow।
- Tech stack এবং major libraries।
- Client live link ও server live link।
- Public client/server GitHub links।
- Local setup, `.env.example`, Prisma migration/seed commands।
- Stripe Test Mode integration ও webhook local testing steps।
- Admin/Organizer/Attendee demo login details (temporary test credentials; real password/secret নয়)।
- Token কোথায় store হয় এবং কেন — Access token memory; refresh token HttpOnly cookie; localStorage ব্যবহার না করার rationale।
- একটি design decision এবং তার কারণ — উদাহরণ: payment webhook + inventory reservation ব্যবহার করে no-overselling নিশ্চিত করা।
- Known limitations, যেমন live payment mode assessment scope-এর বাইরে।

**Git history:** Setup, schema, auth, event CRUD, inventory, Stripe checkout, webhook, dashboard, tests, deployment — আলাদা meaningful commits; giant single commit নয়।

**Acceptance:** README অনুসরণ করে fresh clone থেকে backend setup করা যায়; demo role account কাজ করে; links/public repos/test credentials submission form-এ দেওয়া সম্ভব।

---

## 20. Recommended Commit Sequence

```text
chore(server): initialize express typescript project
chore(server): configure prisma postgres and environment validation
feat(server): add core middleware and api error handling
feat(auth): add email password registration and jwt sessions
feat(auth): add google identity token login
feat(admin): add user role and account status management
feat(events): implement organizer event crud and publish workflow
feat(ticket-types): implement ticket tier crud and inventory validation
feat(events): add server-side search filters sorting and pagination
feat(bookings): add atomic ticket reservation and booking history
feat(payments): integrate stripe test checkout sessions
feat(payments): verify stripe webhooks and confirm bookings idempotently
feat(tickets): issue qr tickets and add organizer check-in
feat(dashboard): add role-based database statistics
feat(admin): add payment overview and audit logging
feat(jobs): release expired holds and reconcile checkout sessions
 test(server): add auth booking payment and concurrency tests
chore(server): prepare production deployment and documentation
```

Commit message conventional prefix project জুড়ে consistent রাখতে হবে; commit বাস্তবেই সেই scope-এর কাজ সম্পন্ন হলে তৈরি করবে।

---

## 21. Suggested End-to-End Demo Scenario

Assessment demo-তে নিচের flow live database ও Stripe Test Mode দিয়ে দেখাতে হবে:

1. নতুন Attendee email/password দিয়ে register/login করবে; Google login-ও আলাদাভাবে দেখাবে।
2. Attendee public event listing-এ search/filter করে একটি published event open করবে।
3. Event details-এ ticket tier ও available quantity দেখবে।
4. Attendee 2টি ticket checkout করবে; backend temporary inventory reserve করবে।
5. Stripe test Checkout-এ redirect করে successful test payment করবে।
6. Stripe webhook server-এ পৌঁছাবে; signature verified হবে; booking `CONFIRMED`, payment `SUCCEEDED`, inventory reserved থেকে sold হবে; দুইটি unique ticket issue হবে।
7. Attendee history/dashboard-এ booking ও payment status দেখবে; নিজের ticket QR দেখবে।
8. Organizer login করে নিজের event sales, revenue, booking এবং check-in দেখবে; অন্য Organizer-এর data access করতে পারবে না।
9. Admin login করে all users/payments দেখতে, user role change ও block/unblock করতে পারবে। Blocked user পুরোনো token দিয়েও private API access পাবে না।
10. দ্বিতীয় parallel booking attempt দিয়ে শেষ ticket overselling prevention দেখানো হবে।
11. Failed/expired payment flow চালিয়ে pending hold release দেখানো হবে।

---

## 22. Teaching Video-এর জন্য Recommended Concept

Hiring Task 2-এর দুইটি ভিডিও একই feature-এর ওপর করতে হবে। এই project-এ সবচেয়ে ভালো concept:

**Concept: Stripe Webhook + Atomic Ticket Reservation (No Overselling)**

- **Video 1 — Theory (8–12 min):** Booking hold কেন দরকার, two users last ticket একসঙ্গে কিনতে চাইলে race condition কী, database transaction/atomic update কীভাবে সাহায্য করে, Stripe redirect আর verified webhook-এর পার্থক্য, বাস্তব জীবনের concert ticket counter analogy।
- **Video 2 — Hands-on (8–12 min):** Ticket inventory schema, conditional `updateMany`, transaction, Checkout Session create, raw-body webhook signature verification, duplicate event idempotency এবং success/failure test দেখানো।
- Beginner mistake: client-sent price trust করা, success URL hit-এ booking paid করা, webhook signature raw body ছাড়া verify করা, duplicate webhook ignore না করা, reservation release দুবার করা।

Video-তে শুধুমাত্র নিজের implemented ও test-passed code explain করতে হবে। কোনো code না বুঝে copy করে demo দেওয়া যাবে না।

---

## 23. Final Hiring Requirement Acceptance Checklist

### Roles & Dashboard

- [ ] তিনটি role এবং পৃথক permission implemented।
- [ ] Login-এর পরে frontend role অনুযায়ী dashboard route; backend `/dashboard/me` scoped real DB stats দেয়।
- [ ] Admin সব users দেখতে পারে।
- [ ] Admin user role change করতে পারে।
- [ ] Admin user block/unblock করতে পারে; blocked user private API access করতে পারে না।

### Authentication & JWT

- [ ] Email/password register/login।
- [ ] Google login; token server-side verified।
- [ ] Server login-এ access JWT issue করে।
- [ ] সব private API JWT middleware দিয়ে verify হয়।
- [ ] Role middleware invalid role access block করে।
- [ ] Frontend protected route + intended URL return support (client integration)।
- [ ] Secret environment variable-এ।
- [ ] README-তে access/refresh token storage rationale লেখা।

### CRUD & Data Access

- [ ] Event full CRUD/publish/cancel policy।
- [ ] TicketType full CRUD/deactivate policy।
- [ ] Owner-only edit/delete service/repository layer-এ enforce।
- [ ] Server-side search/filter/sort/pagination।
- [ ] Client এবং server validation (client integration + Zod server)।

### Booking & Stripe

- [ ] Browse/list/detail flow।
- [ ] Booking creation/temporary inventory hold।
- [ ] Stripe Checkout Test Mode।
- [ ] Webhook signature verified; payment amount/currency/database booking match।
- [ ] Webhook ছাড়া booking confirmed হয় না।
- [ ] `BookingStatus.PAYMENT_REVIEW` late/ambiguous successful payment after inventory release handle করে; Payment `SUCCEEDED` থাকতে পারে, ticket issue হয় না এবং Admin refund verified webhook দিয়ে reconcile হয়।
- [ ] Booking status flow implemented।
- [ ] No overselling/concurrent reservation test passed।
- [ ] User নিজের booking history/payment status দেখতে পারে।
- [ ] Admin সব payment দেখতে পারে।

### Quality & Delivery

- [ ] Mobile/tablet/desktop UI states — frontend requirement; API empty/error/loading-friendly contract supports it।
- [ ] Live client এবং live server।
- [ ] Private route reload/refresh flow client-server together verified।
- [ ] Client ও server public repositories।
- [ ] Meaningful commit history।
- [ ] README required contents complete।
- [ ] Admin/Organizer/Attendee test login details prepared।
- [ ] Two teaching videos (8–12 min each), Bangla teaching, screen + clear voice, facecam encouraged।
- [ ] Submission form-এর সব links viewable/public access-এ।

---

## 24. Scope Control — Mandatory vs Optional

### Mandatory — আগে complete করতে হবে

- Project setup, PostgreSQL/Prisma schema/migrations।
- Email/password auth, Google login, JWT, refresh/logout।
- Three roles, role middleware, user block/role admin APIs।
- Event + TicketType CRUD ও ownership।
- Event search/filter/sort/pagination।
- Booking, concurrency-safe temporary inventory reservation।
- Stripe Test Checkout Session + signed/idempotent webhook।
- Booking history/payment status, role-wise real dashboards, Admin payment list।
- Tests, README, deployment readiness।

### Bonus — Mandatory green হওয়ার পরে

- Email receipt/notification।
- QR tickets ও organizer check-in।
- Refund API/advanced cancellation automation।
- Image upload (Cloudinary/S3; local disk production storage নয়)।
- Real-time booking updates (Socket.IO/SSE)।
- Advanced analytics/CSV export।
- Rate-limit Redis store এবং background queue।

Bonus feature-এর কারণে mandatory feature, security, test বা deployment অসম্পূর্ণ রাখা যাবে না।

---

## 25. External Documentation / Technical References

Implementation-এর সময় official documentation-এর current version দেখে API detail যাচাই করতে হবে:

- Stripe Checkout: https://docs.stripe.com/payments/checkout
- Stripe Checkout fulfillment/webhook events: https://docs.stripe.com/checkout/fulfillment
- Stripe webhook signature verification: https://docs.stripe.com/webhooks/signature
- Stripe webhook event types: https://docs.stripe.com/api/events/types
- Stripe global availability: https://stripe.com/global
- Prisma PostgreSQL connector: https://www.prisma.io/docs/orm/overview/databases/postgresql
- Prisma transactions: https://www.prisma.io/docs/orm/prisma-client/queries/transactions
- Prisma CRUD / atomic operations: https://www.prisma.io/docs/orm/prisma-client/queries/crud
- Express documentation: https://expressjs.com/
- Google Identity ID token verification: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

**Stripe country availability note:** Stripe-এর current global availability list-এ Bangladesh listed নয়। তাই hiring assessment-এর Stripe Test Mode integration এবং বাংলাদেশ থেকে নিজের merchant account খুলে real-money Live Mode চালানো—দুটি আলাদা বিষয়। Test Mode demo-এর জন্য আগে থেকে access থাকা Stripe account/test credentials ব্যবহার করা যাবে; production live payment activate করার আগে account country eligibility ও Stripe-এর current requirements যাচাই করতে হবে। Eligibility না থাকলে Bangladesh-supported local gateway-কে আলাদা gateway adapter হিসেবে evaluate করতে হবে; এই hiring task-এর requested Stripe sandbox implementation বাদ দেওয়া হবে না।

---

## 26. Final Implementation Rule

এই plan বাস্তবায়নের সময় প্রতিটি phase-এর আগে current repository state, `doc/API-CONTRACT.md` এবং আগের phase-এর code review করতে হবে। Existing working logic অকারণে rewrite করা যাবে না। প্রতিটি phase-এ:

1. আগে relevant files/readme/config/schema inspect।
2. তারপর exact new/update file list এবং implementation plan।
3. তারপর ছোট, focused implementation।
4. Typecheck, lint, unit/integration test চালানো।
5. Security, ownership, concurrency ও failure path review।
6. Phase acceptance checklist pass হলে commit এবং next phase।

**Definition of Done:** Feature শুধু happy path-এ কাজ করলেই complete নয়। Validation, authorization, ownership, database constraints, duplicate requests, provider failure, concurrency, empty/error state, logging, tests ও README coverage যাচাই না করা পর্যন্ত phase complete ঘোষণা করা যাবে না।

---

## Phase 9 Implementation Notes — Public Event Discovery

**Implemented in the Event module** (existing module extended; no duplicate module or pagination utility introduced).

- Public endpoint: `GET /api/v1/events`.
- Search: case-insensitive substring across title, description, venue and city.
- Filters: exact case-insensitive city, shared category allowlist, inclusive event-start date range, and optional currently available/sales-active ticket filter.
- Sort: allowlist `startsAt | createdAt | title`; stable `id ASC` tie-breaker.
- Pagination: page 1–10000, pageSize 1–50, defaults 1 and 12.
- Public response uses a dedicated Prisma select and excludes organizerId, internal status and organizer relation.
- Count and list share one where object and execute under PostgreSQL Repeatable Read.
- Tests cover query defaults, normalization, invalid input, filters, stable sort, pagination and availability criteria.
- Added reusable `src/utils/pagination.util.ts`; Event and User modules now share offset and metadata calculations. No new runtime/development dependency or schema migration is required; existing event indexes are reused.

**Local verification remains mandatory:** run typecheck, lint, full tests and build against the checked-out branch before declaring Phase 9 complete.

---

## Phase 10 Implementation Notes — Booking Core & Inventory Reservation

- Added the `booking` module with repository/service/controller/routes/validation/interface/policy layers.
- Added attendee-only booking creation at `POST /api/v1/bookings/checkout`, buyer-owned paginated history at `GET /api/v1/bookings/me`, buyer-owned detail at `GET /api/v1/bookings/:bookingId`, and owner cancellation at `POST /api/v1/bookings/:bookingId/cancel`.
- Server loads event and ticket data, validates published/future event state, active ticket and sales window, enforces one event and one currency per booking, and calculates all amounts from database prices.
- Ticket inventory is reserved with conditional atomic updates in stable ticket-type ID order inside a Serializable transaction. A failed later update throws a transaction abort so all earlier inventory changes roll back. Serialization conflicts are retried once.
- Booking items preserve ticket name/unit-price/line-total snapshots. A pending Payment attempt is created in the same transaction; no Stripe session or paid state is fabricated.
- Required `Idempotency-Key` is unique per buyer. A SHA-256 fingerprint of sorted ticket type/quantity pairs distinguishes safe retries from reuse of the same key with a different payload.
- Added `Booking.idempotencyRequestHash` and a separate additive migration. Existing rows remain nullable for backward compatibility.
- Cancellation and expiry use compare-and-set state transitions and release reserved inventory only after a successful pending-booking transition. Repeated calls cannot increment inventory twice. `expirePendingBookings` is available for the future Phase 15 worker; no scheduler is started in Phase 10.
- Added booking validation and service unit tests. API contract documents the interim Phase 10 response; Phase 11 will append a real Stripe Checkout URL after Stripe integration.

**Local verification remains mandatory:** run `npm run prisma:generate`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`. Database migration must be applied with `npm run prisma:migrate:dev` locally (or `npm run prisma:migrate:deploy` in the deployment environment). Do not mark Phase 10 complete until all checks and a PostgreSQL-backed concurrency test confirm that parallel buyers cannot reserve the same final ticket.

---

## Phase 11 Implementation Notes — Stripe Test Checkout Session Creation

- Added the official Stripe Node SDK (stripe@23.4.0) and updated both package.json and package-lock.json.
- Added lazy Stripe client initialization. It does not instantiate during app import/build; Checkout requests require STRIPE_SECRET_KEY and the key prefix must match STRIPE_MODE.
- Added a Stripe gateway abstraction. Checkout Session creation uses server-owned BookingItem snapshots, mode=payment, buyer email, booking/payment metadata, and a stable idempotency key derived from the internal Payment ID.
- The checkout URL is accepted only when it is HTTPS and hosted on the expected checkout.stripe.com domain. Stripe Session mode, status, livemode, booking/payment metadata, amount, currency and expiry are checked before persistence.
- Added PaymentRepository to load the buyer-owned booking/payment snapshot, align the booking hold with the deterministic Stripe Session expiry, and persist Session ID, hosted URL and PaymentIntent ID atomically. Raw Stripe IDs are not returned to the browser.
- Added nullable Payment.stripeCheckoutSessionUrl plus an additive migration. Existing payment rows remain compatible.
- Added nullable Payment.checkoutCreationStartedAt and Payment.checkoutExpiresAt plus additive migrations. A serializable DB claim coordinates Checkout creation with concurrent cancellation: cancellation cannot release inventory while the Stripe request is in flight; it returns a retryable 503 until the Session can be expired or the create attempt is resolved. The exact Checkout expiry is persisted with the claim and reused on every retry.
- Added STRIPE_CHECKOUT_SESSION_MINUTES=65 (bounded 30–1440). It must be at least BOOKING_HOLD_MINUTES + 35 so a Checkout Session created near the original hold deadline still satisfies Stripe's minimum expiry window. The fixed expiry is derived from Booking.createdAt, so retry requests use identical Stripe parameters and the same Stripe idempotency key.
- Updated POST /bookings/checkout: new bookings return HTTP 201; idempotent replays return HTTP 200 and the same persisted checkoutUrl. Browser success/cancel URLs include the booking reference; redirect does not confirm payment.
- Definitive Stripe invalid-request/authentication/permission failures trigger the booking's atomic checkout-failure compensation path and release reserved inventory. Ambiguous network/API failures retain the hold until its aligned expiry and return a retry-safe 503; retries reuse the same Stripe idempotency key. The scheduled expiry/reconciliation worker remains Phase 15.
- Payment remains PENDING and Booking remains PENDING_PAYMENT in this phase. No client redirect or Checkout Session response can mark a payment successful. Verified webhook fulfillment belongs to Phase 12.
- Added PaymentService tests for snapshot pricing, idempotency, existing-session replay, expired hold, amount mismatch, definitive compensation, ambiguous network failure and Checkout URL host validation.
- Attendee cancellation now expires the open Stripe Checkout Session first, then atomically releases the reservation. If Stripe reports the Session is complete or its state cannot be determined, inventory is not released; this avoids a still-payable hosted link after cancellation.

**Local verification required before accepting Phase 11:** run npm ci, npm run prisma:generate, npm run prisma:migrate:dev, npm run typecheck, npm run lint, npm run test, and npm run build. Then use Stripe Test Mode and Stripe CLI to verify a real Checkout URL and repeat the same Idempotency-Key request. Do not treat a browser success redirect as payment confirmation.

---

## Phase 12 Implementation Notes — Signed Stripe Webhook & Ticket Fulfillment

- Added the public provider endpoint `POST /api/v1/webhooks/stripe`. It is mounted before Express JSON/urlencoded parsers and before the browser/API global rate limiter. The endpoint accepts only the original `application/json` raw request bytes (1 MB maximum); no authentication cookie or client-supplied payment status is used.
- Stripe signature verification is performed by the Stripe gateway using the exact raw Buffer, `Stripe-Signature` header and `STRIPE_WEBHOOK_SECRET`. Missing configuration returns a service-unavailable response; missing/invalid signature or malformed signed payload returns HTTP 400. Database processing errors propagate as 5xx so Stripe can retry.
- Added `stripe.webhook.repository.ts` with a Serializable transaction. The unique `StripeWebhookEvent.stripeEventId` record, payment/booking/inventory/ticket mutations and final `PROCESSED` state commit together. A failed transaction rolls back the event claim; Stripe retry can process it again. A duplicate already-processed/failed event is acknowledged without repeating fulfillment.
- Enforced both event `livemode` and Checkout Session `livemode` against `STRIPE_MODE`. Checkout metadata, `client_reference_id`, internal Payment/Booking IDs, provider, Session ID, PaymentIntent ID (when already stored), amount, currency, mode and Session status are checked before any fulfillment transition.
- `checkout.session.completed` and `checkout.session.async_payment_succeeded` share one fulfillment path and require `payment_status=paid`. For a zero-value booking only, `payment_status=no_payment_required` is also accepted when the server-side Payment amount is exactly zero. A completed Session with `payment_status=unpaid` is recorded as awaiting asynchronous settlement; it does not confirm a booking or issue tickets.
- Successful payment fulfillment runs in one DB transaction: reserved inventory moves to sold inventory, Booking becomes `CONFIRMED`, Payment becomes `SUCCEEDED`, one cryptographically random unique ticket code is created per booked unit, and an AuditLog entry is recorded. Any inventory invariant failure rolls back the complete operation and allows Stripe retry.
- A paid Session received after inventory hold expiry/release changes the Booking to `PAYMENT_REVIEW`, records `LATE_PAYMENT_AFTER_RELEASE`, and records Payment `SUCCEEDED`; it never issues tickets or re-reserves inventory. An inconsistent already-succeeded Payment with a still-pending Booking is also routed to review rather than issuing duplicate tickets.
- `checkout.session.expired` and `checkout.session.async_payment_failed` release reserved inventory only after a pending-state check and in the same transaction as Booking/Payment state updates. `payment_intent.payment_failed` records failure context without prematurely releasing a still-open Checkout Session reservation.
- `charge.refunded` reconciles a full refund to Payment/Booking `REFUNDED` and cancels active issued tickets. Partial refunds are deliberately not treated as full refunds; they are audit-logged for manual review. Sold inventory is not automatically restocked on refund.
- Unknown event types are safely acknowledged without mutating booking/payment state. Processing outcomes are logged without logging webhook secrets or raw payment details.
- Added service-level tests for raw-payload signature verification ordering, duplicate deliveries, and retryable repository failures. Repository/database integration tests and Stripe CLI end-to-end tests remain required before marking Phase 12 fully verified.
- No new database migration was added because the existing Prisma schema already defines `StripeWebhookEvent`, `WebhookProcessingStatus`, `IssuedTicket`, `PAYMENT_REVIEW` and the required payment/booking fields. Confirm the corresponding migration is present and applied in the target database before testing.

**Local verification required before accepting Phase 12:** run `npm ci`, `npm run prisma:generate`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`. Start the server with a Stripe Test Mode key and the webhook signing secret supplied by `stripe listen --forward-to localhost:<PORT>/api/v1/webhooks/stripe`. Verify successful payment, failed/expired session, invalid signature, duplicate delivery, late payment after inventory release, exact issued-ticket count and inventory counters. Do not mark Phase 12 complete until PostgreSQL-backed integration tests and Stripe CLI test-mode checks pass.

---

## Phase 13 Implementation Notes — Booking History, Issued Tickets & Organizer Check-in

- Added a dedicated `ticket` module. It reuses the existing Prisma singleton, pagination utility, API error/response conventions, authentication/authorization middleware and AuditLog table; no duplicate utility or database client was introduced.
- Added attendee-only `GET /tickets/me` and `GET /tickets/:ticketId`. Repository filters always include authenticated `ownerId`; non-owned ticket IDs return 404. Existing `GET /bookings/me` and `GET /bookings/:bookingId` remain the booking history source. Added `GET /payments/me` to return the attendee's own paginated payment attempts with booking/ticket/event snapshots and payment status.
- Ticket history includes cancelled/refunded/used records for the ticket owner. The raw database `ticketCode` is stripped from API responses. A `qrPayload` is returned only when ticket status is `ACTIVE`, booking status is `CONFIRMED`, and a related Payment has status `SUCCEEDED`; all other states return `null`.
- The QR payload is the existing 256-bit random ticket code generated at Phase 12 issuance (`randomBytes(32).toString('hex')`). It is a bearer credential and is never returned in organizer/admin event ticket lists or written to logs. Client presentation code converts the authenticated owner's payload into a QR image; no new QR package was added to the server.
- Added paginated `GET /events/:eventId/tickets` for the event-owning Organizer and Admin. Organizer access is scoped in the event lookup by `organizerId`; Admin may inspect any event. The response contains owner identity, booking reference, ticket name snapshot and status, but never the ticket code.
- Added Organizer-only `POST /events/:eventId/check-in`. It validates the exact 64-character lowercase hex ticket code, verifies event ownership and the event's published time window, then verifies ticket/event match, ACTIVE ticket status, CONFIRMED booking and at least one SUCCEEDED payment.
- Check-in uses a PostgreSQL Serializable transaction and conditional `updateMany` compare-and-set (`status=ACTIVE`, same event, confirmed booking, succeeded payment). Only one concurrent scan can change the ticket to `USED`; duplicate scans return 409. `checkedInAt`, `checkedInBy`, and `TICKET_CHECKED_IN` AuditLog are committed in the same transaction.
- Refund webhook cancellation and ticket check-in both use conditional state transitions; the check-in update rechecks booking/payment state in the database predicate, so a cancelled/refunded ticket cannot be consumed after its state has changed.
- Added service and repository tests for owner scoping, QR payload suppression, Organizer/Admin list scope, event window, payment/booking requirements, conditional one-time check-in and duplicate scan behavior.
- No Prisma schema change or migration is required; existing `IssuedTicket` fields and indexes cover the ticket implementation. Payment history reuses the existing Payment/Booking relations and shared pagination utility. No dependency installation is required.
- QR image encoding remains a client-side presentation task: use the returned `qrPayload` with a QR renderer in the frontend. Never use a third-party hosted QR service because that would disclose the bearer ticket code.

## Phase 14 Implementation Notes — Role-wise Dashboards & Admin Payments

- Added `GET /dashboard/me` with database-backed role dispatch for ATTENDEE, ORGANIZER and ADMIN. Attendee queries are buyer-scoped; Organizer event, booking, ticket-sales and captured-payment queries are scoped through the authenticated organizer's own events.
- Attendee dashboard returns booking counts by status, active upcoming ticket count, payment counts by status and recent own bookings.
- Organizer dashboard returns event counts by status, sold ticket quantity, pending-payment and confirmed booking counts, successful captured revenue grouped by currency, upcoming own events and recent own-event bookings.
- Admin dashboard returns user counts/role distribution, event and booking status counts, payment status/currency aggregates, currency-wise gross/refunded/net amounts, recent payments and recent audit actions. Money is never summed across different currencies. Pending payment is not counted as captured revenue.
- Added Admin-only `GET /admin/payments` with bounded pagination, status/currency/date filters and case-insensitive search across booking code and buyer identity. Stripe identifiers and internal failure details are excluded from the list response.
- Added Admin-only `GET /admin/bookings/:bookingId/payment-review`; it only returns `PAYMENT_REVIEW` bookings and strips internal Stripe PaymentIntent identifiers from the response.
- Added Admin-only `POST /admin/bookings/:bookingId/refund`. The repository atomically claims Booking and Payment as `REFUND_PENDING` in a Serializable transaction and records actor/reason. Stripe full refund uses a deterministic booking-scoped idempotency key. A definitive Stripe rejection restores `PAYMENT_REVIEW`/`SUCCEEDED`; an ambiguous provider/network outcome stays `REFUND_PENDING` for safe retry with the same key.
- Refund initiation never writes `REFUNDED`. The existing signature-verified `charge.refunded` webhook remains the only finalizer and cancels active tickets through the existing webhook flow. Stripe refund ID/status are appended to the admin refund audit record.
- Added dashboard role-dispatch and Admin refund lifecycle service tests. Reused the existing Prisma singleton, pagination utility, response/error conventions and authentication/authorization middleware; no new dependency or schema migration was added.
- Updated the server API contract with dashboard/admin payment routes, filters and refund state behavior.
- Reviewed existing indexes used by dashboard/payment filters (including Event organizer/status/date, Booking buyer/status/hold, and Payment status/createdAt). No speculative index migration was added without database `EXPLAIN (ANALYZE, BUFFERS)` evidence; verify query plans against production-like data before adding further indexes.

**Local verification required before accepting Phase 14:** run `npm ci`, `npm run prisma:generate`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test`, and `npm run build`. Then verify each dashboard role against PostgreSQL fixtures with multiple organizers/currencies; confirm Organizer A cannot receive Organizer B's metrics; verify all payment filters and pagination; and use Stripe Test Mode + Stripe CLI to test full refund success, duplicate request, definitive rejection, ambiguous retry, and verified `charge.refunded` finalization. Do not mark Phase 14 fully verified until these checks pass.

---

**Local verification required before accepting Phase 13:** run `npm ci`, `npm run prisma:generate`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test`, and `npm run build`. Then use PostgreSQL integration tests to prove two simultaneous scans result in exactly one `USED` transition and one AuditLog record. Test foreign attendee access, Organizer A scanning Organizer B's event, cancelled/refunded/unpaid tickets, and scans before/after the event window. Do not mark Phase 13 fully verified until those checks pass.
