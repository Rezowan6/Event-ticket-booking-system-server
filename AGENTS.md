# AGENTS.md — Event Ticket Booking System Server

এই ফাইলটি repository-তে কাজ করা AI coding agents ও developers-এর জন্য বাধ্যতামূলক নির্দেশনা।

## Source of truth

Project-এর feature scope ও phase order-এর source of truth:

`doc/EVENT-TICKET-BOOKING-SERVER-IMPLEMENTATION-PHASE-PLAN-BN.md`

Endpoint, request/response DTO, enum, pagination ও client-server integration-এর canonical contract:

`doc/API-CONTRACT.md`

Client repository-র `doc/API-CONTRACT.md` এই server copy-এর identical mirror হতে হবে; contract পরিবর্তন হলে দুই repository ও দুই implementation plan একই change-এ update করতে হবে।

কোনো implementation শুরু করার আগে plan-এর সংশ্লিষ্ট section পড়বে এবং repository-র বর্তমান code/config/schema inspect করবে।

## 1. Project identity and stack

- Project: Event Ticket Booking System — Web Instructor Trainee Hiring Task.
- Runtime: supported Node.js LTS, Express 5, TypeScript.
- Database: PostgreSQL.
- ORM: Prisma ORM + Prisma Client.
- Payment: Stripe Checkout, Test Mode/Sandbox for the hiring assessment.
- Validation: Zod.
- Authentication: email/password, Google ID token verification, JWT access token and refresh-token session.
- Architecture: modular monolith.

এই server repository-তে Sequelize, MySQL, MongoDB, Next.js server logic বা দ্বিতীয় ORM introduce করা যাবে না। Next.js আলাদা client repository-র জন্য। প্রয়োজন ছাড়া dependency যোগ করবে না।

## 2. Mandatory architecture

প্রতিটি feature module-এ dependency direction বজায় রাখতে হবে:

`Repository → Service → Controller → Routes`

প্রয়োজন অনুযায়ী প্রতিটি module-এ থাকবে:

- `<module>.interface.ts` — DTO, input/output এবং module types.
- `<module>.validation.ts` — Zod body/params/query schemas.
- `<module>.repository.ts` — Prisma database access only.
- `<module>.service.ts` — business rules, ownership, state transitions ও transaction orchestration.
- `<module>.controller.ts` — HTTP request/response mapping; thin controller.
- `<module>.routes.ts` — middleware, validation ও controller composition.

Rules:

1. Repository Express types import করবে না এবং HTTP response return করবে না।
2. Service Express `Request`/`Response`-এর ওপর নির্ভর করবে না; typed input ও authenticated actor context নেবে।
3. Controller সরাসরি Prisma call করবে না বা business logic রাখবে না।
4. Routes-এ domain logic লেখা যাবে না।
5. Central database module-এর একটি configured Prisma Client share করবে; per-request/per-module Prisma instance নয়।
6. Central app/server bootstrap, route registration, middleware, configuration ও utilities reuse করবে।
7. Giant files, duplicate helpers, circular dependencies এবং unnecessary abstractions এড়িয়ে চলবে।

## 3. Implementation workflow

Repository-তে documentation থাকলেই source code/schema/endpoint implement করা আছে ধরে নেওয়া যাবে না।

প্রতিটি phase-এ:

1. Implementation plan-এর matching phase এবং সংশ্লিষ্ট API/schema section পড়বে।
2. Current branch, working tree, package scripts, source files, migrations ও tests inspect করবে।
3. Exact NEW/UPDATE file list এবং intended changes নির্ধারণ করবে।
4. শুধু current phase-এর scope implement করবে; পরবর্তী phase আগেভাগে শুরু বা unrelated working logic rewrite করবে না।
5. Prisma schema, migration, Zod validation, service DTO, API response, tests ও README consistent রাখবে।
6. Formatting, lint, TypeScript build/typecheck এবং relevant tests চালাবে।
7. Authorization, ownership, concurrency, idempotency, provider failure ও secret handling review করবে।
8. Test evidence ছাড়া phase checklist complete mark করবে না।
9. ছোট, meaningful commits করবে। Force-push, history rewrite বা secret commit নয়।

Plan ও existing implementation conflict করলে দুটো inspect করে exact conflict ব্যাখ্যা করবে এবং minimal safe decision নেবে। Blindly existing behavior discard করবে না।

## 4. Roles and authorization

শুধু এই roles থাকবে:

- `ATTENDEE`
- `ORGANIZER`
- `ADMIN`

Public email/password বা Google registration-এ কেবল `ATTENDEE` assign করা যাবে। Registration payload, OAuth claims, profile update বা client data থেকে requested role গ্রহণ করা যাবে না।

সব private route-এ access JWT verify এবং current account status check বাধ্যতামূলক। Blocked user-এর আগের unexpired JWT থাকলেও access deny করতে হবে।

Role এবং ownership আলাদা করে enforce করতে হবে:

- Organizer event/ticket-type operation authenticated `organizerId` scope-এ হবে।
- Attendee booking/payment/ticket history authenticated `buyerId`/owner scope-এ হবে।
- Admin-only operation explicit Admin authorization এবং audit logging ব্যবহার করবে।
- Client-supplied `role`, `organizerId`, `buyerId`, `status`, `price`, `totalAmount`, `paymentStatus` বিশ্বাস করা যাবে না।

Cross-account data disclosure ঠেকাতে প্রয়োজন অনুযায়ী non-disclosing `404` ব্যবহার করবে।

## 5. Database and Prisma rules

- PostgreSQL persistent data-এর source of truth।
- Prisma schema canonical model definition; প্রতিটি schema change-এর reviewed migration থাকতে হবে।
- Relations, unique constraints, indexes ও delete policies explicit করতে হবে।
- Money integer minor unit-এ রাখতে হবে; floating-point arithmetic নয়।
- Currency explicit রাখতে হবে; different currency এক total-এ যোগ করা যাবে না।
- Ticket inventory invariant সবসময় বজায় রাখতে হবে:

  `totalQuantity = availableQuantity + reservedQuantity + soldQuantity`

- Inventory শুধু booking/inventory domain service atomic conditional updates ও Prisma transactions দিয়ে পরিবর্তন করবে।
- Historical booking/payment/ticket reference থাকা Event বা TicketType hard-delete করা যাবে না।
- Listing/filter/sort access path-এর উপযুক্ত index রাখতে হবে।

### Event category contract

Implementation plan অনুযায়ী `Event.category` required normalized lowercase slug হিসেবে `String @db.VarChar(50)` হবে।

Current allowlist:

`concert`, `conference`, `sports`, `festival`, `theater`, `workshop`, `exhibition`, `meetup`, `other`.

Event create, Event update এবং `GET /events?category=...` একই shared server-side category constant ও Zod validation contract ব্যবহার করবে। Create/update-এ arbitrary label এবং list filter-এ ভিন্ন enum/value রাখা যাবে না। Category contract বদলালে Prisma constraint (যদি থাকে), Zod schemas, response types, tests, seed data ও implementation plan একসঙ্গে update করবে।

## 6. Booking and payment invariants

- Booking price/currency current database TicketType records থেকে calculate হবে; client amount বিশ্বাস করা যাবে না।
- Booking creation-এ `Idempotency-Key` ও atomic inventory reservation বাধ্যতামূলক।
- Concurrent request-এ শেষ ticket oversell করা যাবে না।
- Long-running DB transaction-এর ভিতরে Stripe network call করা যাবে না।
- Persisted booking/payment snapshot থেকে Stripe Checkout create হবে এবং stable Stripe idempotency key ব্যবহার করবে।
- Browser success redirect payment proof নয়।
- শুধুমাত্র verified Stripe webhook paid booking confirm ও ticket issue করতে পারবে।
- Webhook signature exact raw request body দিয়ে verify করতে হবে; Stripe mode, Checkout Session ID, booking metadata, amount ও currency match করতে হবে।
- Stripe event ID idempotently process করতে হবে। Replay করলে duplicate ticket, double inventory release বা repeated refund হওয়া যাবে না।
- Stripe/session failure বা expiry-তে compare-and-set state transition দিয়ে reserved inventory release করতে হবে; release idempotent হতে হবে।

### BookingStatus.PAYMENT_REVIEW

`PAYMENT_REVIEW` হলো `BookingStatus`, `PaymentStatus` নয়। Stripe payment সত্যিই `SUCCEEDED` হতে পারে, কিন্তু inventory hold আগেই release হয়ে গেলে বা payment/session data তদন্ত প্রয়োজন হলে booking fulfill করা যাবে না।

Late-payment transition:

`PENDING_PAYMENT → EXPIRED/CANCELLED → PAYMENT_REVIEW`

Inventory release-এর পরে late verified success এলে:

- Actual payment result এবং review reason/timestamp persist করবে।
- Ticket issue করবে না।
- Released inventory mutate করবে না বা reserved inventory আছে এমন ভান করবে না।
- Booking `CONFIRMED` করবে না।
- Hiring scope-এ Admin-reviewed full refund default resolution; API route `POST /api/v1/admin/bookings/:bookingId/refund`, request `{ reason: string }`।
- Refund initiate হলে `REFUND_PENDING`, এবং verified Stripe refund confirmation-এর পরই `REFUNDED` হবে।
- Review/refund actor ও action `AuditLog`-এ রাখতে হবে।

নতুন safe atomic inventory reservation সফলভাবে অর্জিত এবং policy explicitly অনুমোদন না দিলে `PAYMENT_REVIEW` booking fulfill করা যাবে না। নিজের মতো করে re-reservation flow invent করবে না।

## 7. API, validation and error handling

- API prefix ও endpoint contract implementation plan অনুসরণ করবে।
- সব write body, route params ও query Zod দিয়ে validate করতে হবে।
- Downstream layer-এ validated/parsed values ব্যবহার করবে।
- List endpoint-এ bounded page size, allowlisted sort field, deterministic ordering ও consistent filters থাকবে।
- Consistent ApiResponse/error contract এবং centralized global error handler ব্যবহার করবে।
- Appropriate status code: validation `400`, unauthenticated `401`, forbidden `403`, missing/non-disclosed resource `404`, conflict/state/inventory `409`, unexpected server error `500`।
- Stack trace, secrets, password hashes, raw refresh tokens, OAuth tokens বা internal provider payload expose করা যাবে না।
- Error silently swallow করবে না; request/correlation identifier-সহ safe structured log রাখবে।

## 8. Authentication and token security

- Password bcrypt দিয়ে hash করবে; plaintext password কখনো store করবে না।
- Access JWT, refresh JWT ও verification token-এর জন্য আলাদা strong environment secrets ব্যবহার করবে।
- Access JWT short-lived; refresh token HttpOnly, Secure এবং appropriate SameSite cookie-তে থাকবে।
- Database-এ refresh token-এর hash store করবে; plan অনুযায়ী rotation, revocation ও reuse detection implement করবে।
- Access/refresh token localStorage-এ রাখবে না।
- Cookie-authenticated refresh/logout-এ CSRF protection এবং exact CORS origins/credentials configure করবে।
- Google ID token configured Client ID/audience দিয়ে server-side verify করবে; decoded-but-unverified payload বিশ্বাস করবে না।
- Authentication, account recovery ও checkout endpoints rate-limit করবে।

## 9. Stripe integration boundaries

- Stripe SDK code শুধু `modules/payment/gateways/stripe`-এ থাকবে; controller বা unrelated module-এ Stripe import নয়।
- Domain service Stripe-specific object shape থেকে decoupled থাকবে।
- Test Mode keys ও webhook secret শুধু server environment-এ থাকবে; secret-এ `NEXT_PUBLIC_` prefix কখনো নয়।
- General JSON parser route body consume করার আগে webhook route-এ raw-body parsing configure করবে।
- Invalid signature, wrong mode, unknown session association, amount mismatch ও currency mismatch automatic fulfillment reject করবে।
- Stripe calls/refunds idempotent হবে এবং persisted Payment/Booking record-এর সঙ্গে reconcile হবে।
- Refund API request success-কে verified webhook confirmation-এর বিকল্প হিসেবে ধরে `REFUNDED` mark করবে না, যদি agreed source of truth webhook হয়।

## 10. Environment and configuration

- Startup-এ Zod দিয়ে environment variables validate করবে।
- Placeholder-only complete `.env.example` রাখবে।
- `.env`, API keys, webhook secrets, private keys, credentials বা real test-user passwords commit করবে না।
- Production secrets hosting provider-এর secret/environment manager-এ রাখতে হবে।
- Local, test ও production configuration আলাদা রাখবে।
- Production-এ required secret missing থাকলে startup fail করবে।
- Exact frontend origins, safe proxy config, secure cookies এবং HTTPS enforce করবে।

## 11. Tests and definition of done

Non-trivial change-এর সঙ্গে risk অনুযায়ী tests যোগ করতে হবে। Required coverage:

- Authentication, Google verification এবং blocked-account denial।
- Role boundaries এবং cross-owner access denial।
- Event/TicketType CRUD, category validation, filtering ও pagination।
- Booking idempotency, ownership এবং state transitions।
- Inventory invariant ও parallel last-ticket reservation race।
- Stripe signature, mode, amount/currency/session verification।
- Duplicate/late webhooks, expired hold, no-ticket-on-review এবং refund reconciliation।
- Admin role/block action ও audit records।
- List/dashboard endpoint-এর empty/error behavior।

Phase complete বলার আগে available formatting/lint, TypeScript typecheck/build, unit, integration/API এবং relevant concurrency/security tests চালাবে।

Project setup না থাকা বা external service unavailable হওয়ায় কোনো command না চললে সেটি স্পষ্ট বলবে; pass হয়েছে দাবি করবে না।

## 12. Code quality and collaboration

- Small, readable, strongly typed functions ব্যবহার করবে।
- `any` এড়িয়ে চলবে; untrusted boundary-তে `unknown` + validation/narrowing ব্যবহার করবে।
- Duplicate business rules ও magic strings এড়িয়ে shared constants/domain policy helper ব্যবহার করবে।
- Comment-এ obvious code narration নয়; non-obvious design decision ব্যাখ্যা করবে।
- Conventional prefix-সহ meaningful commit message ব্যবহার করবে।
- User explicitly request না করলে push করবে না। Push requested হলে intended branch-এ push করে resulting commit/ref verify করবে।
- এই server task-এ client repository modify করবে না।
- Ambiguous requirement-এ plan-consistent smallest safe decision নেবে ও document করবে; কেবল blocking business decision হলে clarification চাইবে।
