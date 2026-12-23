# Event Ticket Booking System — Client Implementation Phase Plan (বাংলা)

> **Project:** Event Ticket Booking System  
> **Purpose:** Web Instructor Trainee Hiring Task — Task 1-এর client-side implementation  
> **Reference architecture:** [Rezowan6/Mess — module/monthly-settlement-payments/client](https://github.com/Rezowan6/Mess/tree/module/monthly-settlement-payments/client)  
> **Companion server plan:** `EVENT-TICKET-BOOKING-SERVER-IMPLEMENTATION-PHASE-PLAN-BN.md`  
> **Stack:** Next.js App Router + React + TypeScript + Tailwind CSS + TanStack Query + Axios + Zustand  
> **Backend:** Express 5 + TypeScript + PostgreSQL + Prisma + JWT + Google ID Token + Stripe Checkout Test Mode  
> **Architecture:** Feature-based modular client; `App Router → Page/Layout → Module Page/Component → Hook → API Client → Express API`  
> **Document language:** বাংলা; code, identifiers, package names ও technical terms English.

---

## 1. এই ডকুমেন্টের উদ্দেশ্য

এই plan অনুসরণ করে একদম client project setup থেকে শুরু করে complete, responsive, testable ও deployable Next.js application তৈরি করতে হবে। Client implementation অবশ্যই companion Server Plan-এর role, endpoint, DTO, booking/payment lifecycle, response envelope এবং status-এর সঙ্গে consistent হতে হবে।

এই document-এ থাকবে:

- Next.js App Router project setup, dependency ও environment configuration।
- Reference Mess client-এর feature-based module structure, shared UI, API, hooks, query keys ও guards pattern-এর Next.js adaptation।
- Auth, JWT refresh, Google login, client session restore এবং protected routes।
- Public event browse, server-side search/filter/sort/pagination ও event details।
- Organizer event এবং ticket type-এর complete CRUD UI।
- Attendee ticket checkout → Stripe hosted checkout → verified webhook-এর পরে booking status polling → booking/ticket history।
- Attendee, Organizer ও Admin role-wise dashboard/navigation।
- Admin user list, role change, block/unblock, event/booking/payment overview।
- Client/server validation contract, loading/empty/error states, accessibility, responsive UI।
- Automated test, deployment, README, demo accounts এবং hiring submission checklist।

**এই document client implementation plan; এটি server-এর কাজের বিকল্প নয়।** Express backend-ই authorization, price, inventory, booking/payment state ও ownership-এর source of truth থাকবে।

---

## 2. Hiring Task ও Server Plan-এর সঙ্গে Client Mapping

### 2.1 Project scope

**Event Ticket Booking System:** Visitor published events browse করবে। Attendee account তৈরি/login করে event details থেকে ticket quantity select করে booking checkout শুরু করবে। Backend inventory reserve করে Stripe Checkout URL দেবে। Client সেই URL-এ redirect করবে। Stripe webhook verified হওয়ার পরে backend booking `CONFIRMED`, payment `SUCCEEDED` এবং ticket issue করবে। Organizer নিজের event ও ticket types manage করবে। Admin all users, role, account status, events, bookings ও payments manage/monitor করবে।

### 2.2 Role matrix — exact server enum ব্যবহার

| Server role | Frontend landing       | Frontend access                                                                            | Menu / data scope                                                               |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `ATTENDEE`  | `/attendee/dashboard`  | Public events, own bookings, own payments, own tickets, profile UI (server endpoint থাকলে) | Dashboard, Explore Events, My Bookings, My Tickets, Payments, Account           |
| `ORGANIZER` | `/organizer/dashboard` | Own events, own ticket types, own event bookings/sales/check-in                            | Dashboard, My Events, Create Event, Ticket Management, Event Bookings, Check-in |
| `ADMIN`     | `/admin/dashboard`     | Platform-wide users, events, bookings, payments ও stats                                    | Dashboard, Users, Events, Bookings, Payments                                    |

Role values client-এ `ATTENDEE`, `ORGANIZER`, `ADMIN` uppercase-ই থাকবে। আলাদা frontend role enum বানিয়ে server-এর মান পরিবর্তন করা যাবে না।

**Critical rule:** Public registration form-এ role selector থাকবে না। Register/Google login payload-এ role পাঠানো যাবে না। নতুন account-এর role server `ATTENDEE` করবে। Admin role change করলেও UI কেবল request পাঠাবে; server permission না দিলে update সফল বলে state দেখানো যাবে না।

### 2.3 Mandatory requirement mapping

| Hiring Task                               | Client implementation                                                     | Server dependency                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 2–3 role dashboard                        | Role-aware dashboard landing, menu, protected route ও real API stats      | `GET /dashboard/me`                                                          |
| Admin all users, role change, block       | Admin Users page, filters, pagination, action dialog                      | `/admin/users`, `/admin/users/:userId/role`, `/status`                       |
| Email/password auth                       | Register/Login form, validation, session restore                          | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/me`, `/auth/logout` |
| Google login                              | Google credential button; ID token server-এ পাঠানো                        | `POST /auth/google` এবং server verification                                  |
| JWT private API                           | Axios Authorization header, memory-only access token, refresh retry       | `authenticate` middleware ও refresh HttpOnly cookie                          |
| Private routes + returnTo                 | App Router client guard, role guard, safe redirect                        | `/auth/me` authoritative user/role                                           |
| Two full CRUD entities                    | Organizer Event CRUD + TicketType CRUD                                    | Event/TicketType endpoints + ownership checks                                |
| Server-side search/filter/sort/pagination | URL-driven query controls ও server pagination UI                          | `GET /events`; `/admin/users`; organizer list endpoint                       |
| Client/server validation                  | React Hook Form + Zod; server error rendering                             | Server Zod schemas                                                           |
| Browse/detail/booking/pay/save            | Event list/detail; ticket selector; booking checkout; status confirmation | Booking reservation + Stripe Checkout + webhook                              |
| No double booking / no oversell           | Availability and conflict messages; duplicate submit guard                | Atomic inventory transaction; client cannot enforce inventory                |
| Booking history/payment status            | My Bookings, Booking Detail, Payment History                              | `/bookings/me`, `/bookings/:id`, `/payments/me`                              |
| Admin all payments                        | Admin Payments table and status filters                                   | `/admin/payments`                                                            |
| Responsive UI + states                    | Mobile/tablet/desktop; loading, empty, error, retry states                | Stable API response/error format                                             |
| Live client/server + reload               | Next.js deployment; session bootstrap on reload                           | CORS, cookie, refresh endpoint, health endpoint                              |
| README + test login                       | Client README links and credentials section cross-reference               | Seed demo users and deployed API                                             |

---

## 3. Reference Mess Client থেকে যে Architecture অনুসরণ হবে

Reference branch-এ relevant pattern:

- `src/modules/<feature>/` feature-based boundary।
- Feature-এর ভেতরে `api/`, `hooks/`, `components/`, `pages/`, `schemas/`, `types/`, `query/` separation।
- `src/shared/components/`-এ reusable UI, feedback, layouts ও navigation।
- `src/shared/guards/`-এ role/permission guards।
- `src/shared/lib/axios.ts` centralized Axios instance ও auth interceptor।
- `src/services/queryClient.ts` central TanStack Query configuration।
- `src/shared/constants/queryKeys` এবং feature-specific query key/invalidation utilities।
- `src/app/providers/`-এ Auth/Query/Theme provider composition।

### 3.1 Next.js adaptation — কী বদলাবে

1. React Router বাদ; routing হবে **Next.js App Router** file-system routing দিয়ে। `react-router-dom` install করা যাবে না।
2. `src/app/` route segment, layout, loading/error boundary ও page entry point রাখবে।
3. Business logic, API methods, hooks এবং reusable components `src/modules/` ও `src/shared/`-এ থাকবে।
4. `pages/` folder-এর বদলে module page components থাকবে; App Router-এর `page.tsx` শুধু module page render করবে।
5. `src/app/providers.tsx` Client Component হিসেবে QueryProvider/AuthProvider/Theme provider compose করবে।
6. Server Components এবং Client Components-এর boundary explicit হবে। `'use client'` শুধু interaction/hook/browser API লাগে এমন component-এ থাকবে।
7. Server Plan-এর repository/service/controller/routes structure client-এ copy করা হবে না। Client module-এর API/hooks/components/pages boundary যথেষ্ট।
8. Client-এ Prisma Client, database credential, JWT secret, Stripe secret key বা server-only SDK import করা যাবে না।

### 3.2 Layer responsibility

| Client layer           | কাজ                                                                       | যা করা যাবে না                                  |
| ---------------------- | ------------------------------------------------------------------------- | ----------------------------------------------- |
| `app/`                 | Route, layout, metadata, loading/error boundary, public page SSR/prefetch | Domain business rule, raw Axios call ছড়িয়ে লেখা |
| `modules/*/api`        | নির্দিষ্ট module-এর typed HTTP request                                      | UI state বা permission enforcement              |
| `modules/*/hooks`      | TanStack Query `useQuery`/`useMutation` hooks                             | Direct fetch/Axios copy-paste                   |
| `modules/*/query`      | Query keys, invalidation helpers                                          | API call বা component rendering                 |
| `modules/*/components` | Feature-specific forms/cards/tables/modals                                | Backend security rule duplicate করে trust করা   |
| `modules/*/schemas`    | Client-side Zod form/query schemas                                        | Server validation replace করা                   |
| `shared/lib`           | Axios, auth refresh, common client helpers                                | Feature-specific API logic                      |
| `shared/components`    | Button, Input, Modal, Table, skeleton, feedback, layout                   | Business workflow ধরে নেওয়া                     |
| `shared/guards`        | Auth/role route UX gate                                                   | Backend RBAC-এর বিকল্প হওয়া                      |
| `shared/store`         | UI/auth-এর minimal client state                                           | API database data cache করা                     |
| TanStack Query         | Server state/cache/retry/invalidation                                     | Theme/sidebar/modal state রাখা                  |

### 3.3 Mandatory coding rules

1. Feature API call কেবল module-এর `api/*.api.ts` থেকে হবে; component-এ direct Axios call নিষিদ্ধ।
2. `useQuery`/`useMutation` logic feature hooks-এ থাকবে; page-এ business query implementation নয়।
3. সব query key centralized/factory-based হবে; query key-তে relevant pagination/filter params থাকবে।
4. Mutations-এর পরে affected query keys invalidate হবে।
5. Booking/payment mutation-এর automatic blind retry থাকবে না; idempotency key support ছাড়া duplicate payment attempt ঘটানো যাবে না।
6. Loading, empty, error, retry, success state প্রতিটি primary page-এ থাকবে।
7. `any` এড়িয়ে server response-এর typed DTO ব্যবহার করতে হবে। Prisma generated model client-এ import করা যাবে না।
8. Query cache-এ data রাখা হবে; Zustand-এ duplicate event/booking/payment list রাখা যাবে না।
9. Role hide/show শুধু UX; সব unauthorized API request server `403` দিয়ে block করবে।
10. Event/ticket price ও inventory client থেকে mutation payload হিসেবে পাঠানো বা trusted হিসেবে ব্যবহার করা যাবে না।
11. API contract না থাকলে endpoint invent করা যাবে না; আগে Server Plan/API contract update ও agreement করতে হবে।
12. সব user-visible form label, message, button ও error state consistent language/style-এ থাকবে; code identifiers English থাকবে।
13. Components ছোট, reusable ও single responsibility হবে; এক বিশাল page/component-এ পুরো dashboard বা booking flow লেখা যাবে না।
14. Existing reference pattern re-use করতে হবে, কিন্তু Mess-specific tenant/session logic নতুন app-এ অকারণে copy করা যাবে না।

---

## 4. Next.js Rendering Strategy ও Authentication Design

এই project-এ Next.js App Router ব্যবহার হবে; TanStack Query বাদ নয়। Public content এবং private user data আলাদা rendering boundary-তে থাকবে। Next.js App Router-এ page/layout default Server Component; interaction/custom hooks/browser API দরকার হলে Client Component করা হয়। TanStack Query-এর App Router integration-এ request-wise QueryClient ও HydrationBoundary ব্যবহার করা যায়।

### 4.1 Public vs private rendering

| Page/data                          | Rendering strategy                                                               | কারণ                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Home / event landing               | Server Component; public data fetch                                              | SEO, fast first render, public content                         |
| Event listing                      | Server Component prefetch + HydrationBoundary; filters/search client interaction | Initial listing SSR; next filter actions TanStack Query থেকে   |
| Event details                      | Server Component initial fetch/prefetch; ticket selector Client Component        | SEO; live availability client refetch করবে                     |
| Login/Register                     | Server page shell + Client form                                                  | Form interaction, auth mutation                                |
| Attendee/Organizer/Admin dashboard | Client route guard + client TanStack Query                                       | Access token memory-তে; server component private token পাবে না |
| Checkout success/cancel            | Client page + backend status query                                               | Webhook state async; polling/refetch প্রয়োজন                    |

**Private data server-render করার জন্য module-level shared QueryClient ব্যবহার করা যাবে না।** Server-side prefetch করলে প্রতিটি server request-এর জন্য নতুন QueryClient তৈরি করতে হবে; এক user-এর personalized booking/dashboard cache অন্য user-এর কাছে leak হওয়া চলবে না। এই project-এর প্রথম implementation-এ private routes client-side session bootstrap-এর পর load হবে।

### 4.2 Authentication token strategy — Server Plan-এর সঙ্গে exact consistency

- Access JWT: Zustand-এর memory-only state-এ থাকবে। Page reload হলে memory reset হবে — এটি expected; localStorage/sessionStorage persistence থাকবে না।
- Refresh token: Express backend-এর `HttpOnly` cookie-তে থাকবে। JavaScript cookie value পড়বে না।
- API request: Axios `Authorization: Bearer <accessToken>` header যুক্ত করবে এবং refresh cookie-এর জন্য `withCredentials: true` থাকবে।
- Initial session restore: App startup-এ `POST /auth/refresh`; success হলে নতুন access token memory-তে save; তারপর `GET /auth/me` দিয়ে user/role restore।
- Refresh failure: definitive `401` হলে unauthenticated; network/5xx/timeout হলে user-কে logout না করে recoverable bootstrap error + Retry দেখাবে।
- Expired access token: 401 interceptor single-flight refresh করবে, তারপর একবার original request retry করবে। একই সময়ে অনেক request 401 হলে parallel refresh storm হবে না।
- Logout: backend `/auth/logout`; access token clear; Auth/User/Private Query cache clear; role-specific page থেকে public home/login-এ redirect।
- Blocked account: backend `/auth/me`/private endpoint 401 দিলে frontend session clear করে account unavailable message দেখাবে।

### 4.3 Cookie + deployment domain rule

Refresh cookie browser থেকে Express API-তে পাঠানো যায় কিনা তা deploy domain-এর ওপর নির্ভর করবে। Preferred deployment:

```text
Frontend: https://app.example.com
Backend:  https://api.example.com
Cookie:   HttpOnly; Secure; Domain=.example.com; SameSite=Lax (server policy অনুযায়ী)
CORS:     exact origin https://app.example.com + credentials=true
```

দুটি subdomain cross-origin হলেও same-site হতে পারে। Development-এ `localhost:3000` ও `localhost:5000`-এ `withCredentials` এবং exact CORS origin configure করতে হবে।

**অন্য registrable domain-এ client ও API deploy করলে** (যেমন provider-এর default frontend domain ও আলাদা API host), cross-site cookie-এর জন্য `SameSite=None; Secure`, CSRF/origin validation এবং browser third-party cookie restrictions পরীক্ষা বাধ্যতামূলক। সম্ভব হলে custom domain-এর same-site subdomain ব্যবহার করতে হবে। Cookie না পৌঁছালে client token logic বদলে localStorage-এ refresh token রাখা যাবে না; deployment/BFF design ঠিক করতে হবে।

### 4.4 Protected routes এবং intended redirect

- `/dashboard` authenticated user-এর role দেখে উপযুক্ত landing route-এ redirect করবে।
- `/attendee/*` শুধুমাত্র `ATTENDEE`; `/organizer/*` শুধুমাত্র `ORGANIZER`; `/admin/*` শুধুমাত্র `ADMIN` role-এ render হবে।
- `AuthGuard` session bootstrap complete না হওয়া পর্যন্ত loader দেখাবে; unauthenticated হলে `/login?returnTo=<encoded-path>`।
- `RoleGuard` ভুল role হলে user-এর actual dashboard-এ redirect করবে বা Access Denied page দেখাবে।
- Login success-এ `returnTo` parse করে same-origin internal path কি না validate করতে হবে; `https://evil.com` বা `//evil.com` open redirect reject হবে।
- Next.js `middleware`/`proxy`-কে এই token strategy-তে একমাত্র auth gate ধরা যাবে না; access token memory-only এবং refresh token HttpOnly cookie হওয়ায় client bootstrap ও backend verification authoritative থাকবে।
- Guard bypass করে API call করলেও Express role/ownership middleware অবশ্যই deny করবে।

### 4.5 Auth request flow

```text
Browser loads private route
  → AuthProvider checks initialization
  → POST /auth/refresh (HttpOnly cookie automatically attached)
  → receives accessToken
  → save token in memory-only Auth Store
  → GET /auth/me
  → save user snapshot / auth state
  → render role-specific route
  → private queries execute with Bearer access token

Any protected API returns 401
  → Axios response interceptor
  → single shared refresh promise
  → POST /auth/refresh
  → update memory token
  → retry original API once
  → definitive failure: clear session + safe redirect
```

---

## 5. Project Setup ও Folder Structure

### 5.1 Create Next.js project

Root structure server-এর পাশেই রাখতে হবে; repositories আলাদা হলেও project naming consistent থাকবে:

```text
event-ticket-booking-client/
```

Command:

```bash
npx create-next-app@latest event-ticket-booking-client \
  --typescript --eslint --tailwind --app --src-dir \
  --import-alias "@/*"

cd event-ticket-booking-client
```

Setup prompt এলে App Router, TypeScript, `src/` directory, Tailwind CSS এবং import alias `@/*` select করতে হবে। Project তৈরি হওয়ার পরে generated config review করে নিচের architecture apply করতে হবে।

### 5.2 Recommended folder structure

```text
client/
├── public/
│   ├── images/
│   ├── icons/
│   └── placeholders/
├── src/
│   ├── app/
│   │   ├── (public)/
│   │   │   ├── page.tsx                         # home / event discovery landing
│   │   │   ├── events/
│   │   │   │   ├── page.tsx                     # public listing + SSR prefetch
│   │   │   │   └── [eventId]/page.tsx            # event details + metadata
│   │   │   └── layout.tsx                       # public site shell
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   ├── register/page.tsx
│   │   │   └── layout.tsx
│   │   ├── (attendee)/
│   │   │   ├── attendee/layout.tsx              # AuthGuard + ATTENDEE guard
│   │   │   ├── attendee/dashboard/page.tsx
│   │   │   ├── attendee/bookings/page.tsx
│   │   │   ├── attendee/bookings/[bookingId]/page.tsx
│   │   │   ├── attendee/tickets/page.tsx
│   │   │   └── attendee/payments/page.tsx
│   │   ├── (organizer)/
│   │   │   ├── organizer/layout.tsx
│   │   │   ├── organizer/dashboard/page.tsx
│   │   │   ├── organizer/events/page.tsx
│   │   │   ├── organizer/events/new/page.tsx
│   │   │   ├── organizer/events/[eventId]/page.tsx
│   │   │   ├── organizer/events/[eventId]/edit/page.tsx
│   │   │   ├── organizer/events/[eventId]/tickets/page.tsx
│   │   │   ├── organizer/events/[eventId]/bookings/page.tsx
│   │   │   └── organizer/events/[eventId]/check-in/page.tsx
│   │   ├── (admin)/
│   │   │   ├── admin/layout.tsx
│   │   │   ├── admin/dashboard/page.tsx
│   │   │   ├── admin/users/page.tsx
│   │   │   ├── admin/events/page.tsx
│   │   │   ├── admin/bookings/page.tsx
│   │   │   └── admin/payments/page.tsx
│   │   ├── checkout/
│   │   │   ├── success/page.tsx
│   │   │   └── cancel/page.tsx
│   │   ├── forbidden/page.tsx
│   │   ├── not-found.tsx
│   │   ├── error.tsx
│   │   ├── global-error.tsx
│   │   ├── loading.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── providers.tsx
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── api/auth.api.ts
│   │   │   ├── components/LoginForm.tsx
│   │   │   ├── components/RegisterForm.tsx
│   │   │   ├── components/GoogleLoginButton.tsx
│   │   │   ├── hooks/useLogin.ts
│   │   │   ├── hooks/useRegister.ts
│   │   │   ├── hooks/useGoogleLogin.ts
│   │   │   ├── hooks/useMe.ts
│   │   │   ├── hooks/useLogout.ts
│   │   │   ├── schemas/auth.schema.ts
│   │   │   ├── store/auth.store.ts
│   │   │   ├── types/auth.types.ts
│   │   │   └── utils/authRedirect.ts
│   │   ├── event/
│   │   │   ├── api/event.api.ts
│   │   │   ├── components/EventCard.tsx
│   │   │   ├── components/EventGrid.tsx
│   │   │   ├── components/EventFilters.tsx
│   │   │   ├── components/EventSearch.tsx
│   │   │   ├── components/EventDetails.tsx
│   │   │   ├── components/EventForm.tsx
│   │   │   ├── components/EventTable.tsx
│   │   │   ├── hooks/useEvents.ts
│   │   │   ├── hooks/useEvent.ts
│   │   │   ├── hooks/useOrganizerEvents.ts
│   │   │   ├── hooks/useCreateEvent.ts
│   │   │   ├── hooks/useUpdateEvent.ts
│   │   │   ├── hooks/useDeleteEvent.ts
│   │   │   ├── hooks/usePublishEvent.ts
│   │   │   ├── query/event.queryKeys.ts
│   │   │   ├── query/event.invalidation.ts
│   │   │   ├── schemas/event.schema.ts
│   │   │   ├── types/event.types.ts
│   │   │   └── utils/eventFilters.ts
│   │   ├── ticket-type/
│   │   │   ├── api/ticketType.api.ts
│   │   │   ├── components/TicketTypeForm.tsx
│   │   │   ├── components/TicketTypeList.tsx
│   │   │   ├── components/TicketTypeRow.tsx
│   │   │   ├── hooks/useTicketTypes.ts
│   │   │   ├── hooks/useCreateTicketType.ts
│   │   │   ├── hooks/useUpdateTicketType.ts
│   │   │   ├── hooks/useDeleteTicketType.ts
│   │   │   ├── query/ticketType.queryKeys.ts
│   │   │   ├── query/ticketType.invalidation.ts
│   │   │   ├── schemas/ticketType.schema.ts
│   │   │   └── types/ticketType.types.ts
│   │   ├── booking/
│   │   │   ├── api/booking.api.ts
│   │   │   ├── components/TicketQuantitySelector.tsx
│   │   │   ├── components/BookingSummary.tsx
│   │   │   ├── components/CheckoutButton.tsx
│   │   │   ├── components/BookingStatusBadge.tsx
│   │   │   ├── components/BookingTable.tsx
│   │   │   ├── components/BookingDetail.tsx
│   │   │   ├── hooks/useCreateCheckout.ts
│   │   │   ├── hooks/useMyBookings.ts
│   │   │   ├── hooks/useBooking.ts
│   │   │   ├── hooks/useOrganizerEventBookings.ts
│   │   │   ├── query/booking.queryKeys.ts
│   │   │   ├── query/booking.invalidation.ts
│   │   │   ├── schemas/booking.schema.ts
│   │   │   └── types/booking.types.ts
│   │   ├── payment/
│   │   │   ├── api/payment.api.ts
│   │   │   ├── components/PaymentStatusBadge.tsx
│   │   │   ├── components/PaymentHistoryTable.tsx
│   │   │   ├── components/PaymentProcessingState.tsx
│   │   │   ├── hooks/useMyPayments.ts
│   │   │   ├── hooks/useAdminPayments.ts
│   │   │   ├── hooks/useBookingPaymentStatus.ts
│   │   │   ├── query/payment.queryKeys.ts
│   │   │   └── types/payment.types.ts
│   │   ├── ticket/
│   │   │   ├── api/ticket.api.ts
│   │   │   ├── components/IssuedTicketCard.tsx
│   │   │   ├── components/TicketQrCode.tsx
│   │   │   ├── components/TicketCheckInForm.tsx
│   │   │   ├── hooks/useMyTickets.ts
│   │   │   ├── hooks/useCheckInTicket.ts
│   │   │   ├── query/ticket.queryKeys.ts
│   │   │   └── types/ticket.types.ts
│   │   ├── dashboard/
│   │   │   ├── api/dashboard.api.ts
│   │   │   ├── components/StatsCard.tsx
│   │   │   ├── components/RevenueChart.tsx
│   │   │   ├── components/RecentActivity.tsx
│   │   │   ├── components/AttendeeDashboard.tsx
│   │   │   ├── components/OrganizerDashboard.tsx
│   │   │   ├── components/AdminDashboard.tsx
│   │   │   ├── hooks/useDashboard.ts
│   │   │   ├── query/dashboard.queryKeys.ts
│   │   │   └── types/dashboard.types.ts
│   │   ├── admin/
│   │   │   ├── api/admin.api.ts
│   │   │   ├── components/AdminUserTable.tsx
│   │   │   ├── components/UserRoleDialog.tsx
│   │   │   ├── components/UserStatusDialog.tsx
│   │   │   ├── components/AdminEventTable.tsx
│   │   │   ├── components/AdminBookingTable.tsx
│   │   │   ├── hooks/useAdminUsers.ts
│   │   │   ├── hooks/useUpdateUserRole.ts
│   │   │   ├── hooks/useUpdateUserStatus.ts
│   │   │   ├── hooks/useAdminEvents.ts
│   │   │   ├── hooks/useAdminBookings.ts
│   │   │   ├── query/admin.queryKeys.ts
│   │   │   ├── query/admin.invalidation.ts
│   │   │   ├── schemas/admin.schema.ts
│   │   │   └── types/admin.types.ts
│   │   └── profile/
│   │       ├── api/profile.api.ts
│   │       ├── components/ProfileForm.tsx
│   │       ├── hooks/useUpdateProfile.ts
│   │       ├── schemas/profile.schema.ts
│   │       └── types/profile.types.ts
│   ├── services/
│   │   ├── query/queryDefaults.ts
│   │   └── queryClient.ts
│   ├── shared/
│   │   ├── config/env.ts
│   │   ├── constants/apiEndpoints.ts
│   │   ├── constants/queryKeys.ts
│   │   ├── constants/roles.ts
│   │   ├── constants/routes.ts
│   │   ├── types/api.types.ts
│   │   ├── types/pagination.types.ts
│   │   ├── types/user.types.ts
│   │   ├── lib/axios.ts
│   │   ├── lib/authRefresh.ts
│   │   ├── lib/authSync.ts                 # optional cross-tab sync
│   │   ├── guards/AuthGuard.tsx
│   │   ├── guards/RoleGuard.tsx
│   │   ├── components/ui/
│   │   │   ├── Button.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Select.tsx
│   │   │   ├── Textarea.tsx
│   │   │   ├── Modal.tsx
│   │   │   ├── Dropdown.tsx
│   │   │   ├── Badge.tsx
│   │   │   └── Table.tsx
│   │   ├── components/feedback/
│   │   │   ├── PageLoader.tsx
│   │   │   ├── InitPageLoader.tsx
│   │   │   ├── ErrorState.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   └── TableSkeleton.tsx
│   │   ├── components/layout/
│   │   │   ├── PublicHeader.tsx
│   │   │   ├── PublicFooter.tsx
│   │   │   ├── DashboardShell.tsx
│   │   │   ├── DashboardSidebar.tsx
│   │   │   └── DashboardHeader.tsx
│   │   ├── components/navigation/
│   │   │   ├── RoleNavigation.tsx
│   │   │   └── Breadcrumbs.tsx
│   │   ├── forms/FormInput.tsx
│   │   ├── forms/FormSelect.tsx
│   │   ├── hooks/useDebounce.ts
│   │   ├── hooks/useOnlineStatus.ts
│   │   ├── store/ui.store.ts
│   │   └── utils/formatCurrency.ts
│   └── middleware.ts                        # only if later required for non-sensitive routing hints; not auth source of truth
├── tests/
│   ├── unit/
│   ├── components/
│   ├── integration/
│   └── e2e/
├── .env.example
├── .gitignore
├── next.config.ts
├── postcss.config.mjs
├── tsconfig.json
├── eslint.config.mjs
├── package.json
└── README.md
```

**Folder rule:** Feature files তাদের module-এ থাকবে। `src/app/`-এ large reusable domain component লিখবে না। `profile` UI backend-এ profile update endpoint confirm হলে implement করবে; endpoint না থাকলে শুধু read-only current account details দেখাবে, fake PATCH endpoint বানাবে না।

---

## 6. Third-party Packages ও Tooling

Install করার সময় current compatible stable versions ব্যবহার করতে হবে। `package-lock.json` বা `pnpm-lock.yaml` commit করতে হবে। এক project-এ npm/pnpm/yarn lockfile mix করা যাবে না।

### 6.1 Runtime dependencies

| Package                  | কেন লাগবে                                                                        |
| ------------------------ | -------------------------------------------------------------------------------- |
| `next`                   | Next.js App Router, server rendering, route/layout conventions।                  |
| `react`, `react-dom`     | UI runtime; Next.js compatible version।                                          |
| `@tanstack/react-query`  | Server state, caching, prefetch/hydration, mutations, invalidation ও polling।    |
| `axios`                  | Central API client, credentials, Bearer token, interceptors।                     |
| `zustand`                | Memory-only auth token ও minimal UI state (theme/sidebar)।                       |
| `zod`                    | Client form/query validation; server validation-এর mirror, security boundary নয়। |
| `react-hook-form`        | Form state, field errors ও submission।                                           |
| `@hookform/resolvers`    | React Hook Form + Zod integration।                                               |
| `@react-oauth/google`    | Google Identity credential UI; returned ID token Express backend-এ পাঠানো হবে।   |
| `dayjs`                  | Date/time display; timezone-aware formatting দরকার হলে plugin setup।             |
| `lucide-react`           | Consistent icon system।                                                          |
| `clsx`, `tailwind-merge` | Conditional class এবং Tailwind class conflict handling।                          |
| `react-hot-toast`        | Consistent success/error feedback; reference client-এর existing pattern।         |
| `@tanstack/react-table`  | Admin/user/event/booking/payment tables; server-side manual pagination/sorting।  |
| `recharts`               | Organizer/Admin dashboard chart; API real DB aggregation ফেরত দিলে।              |
| `qrcode.react`           | Server-issued ticket code/URL-এর QR presentation; bonus/issued ticket scope।     |
| `next-themes`            | Optional light/dark/system theme switch; required নয়।                            |

**Stripe SDK frontend-এ লাগবে না।** Server hosted Stripe Checkout Session-এর `checkoutUrl` ফেরত দেবে; client `window.location.assign(checkoutUrl)`/safe location redirect করবে। `@stripe/stripe-js` বা card element ব্যবহার করা যাবে না, কারণ এই design-এ card data frontend handle করে না।

### 6.2 Development / testing dependencies

- `typescript`, `@types/node`, `@types/react`, `@types/react-dom`
- `eslint`, `eslint-config-next`, `prettier`
- `@tanstack/react-query-devtools` (development only render)
- `vitest`, `jsdom`
- `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`
- `msw` — API mocking in tests
- `@playwright/test` — browser end-to-end tests

Next.js Server Components যেগুলো async Server Component, তার সব logic Vitest component test-এ cover হবে এমন ধরে নেওয়া যাবে না; critical route/flow Playwright end-to-end test-এ verify করতে হবে।

### 6.3 Setup command

```bash
npm install @tanstack/react-query @tanstack/react-query-devtools axios zustand zod react-hook-form @hookform/resolvers @react-oauth/google dayjs lucide-react clsx tailwind-merge react-hot-toast @tanstack/react-table recharts qrcode.react next-themes

npm install -D prettier vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event msw @playwright/test
```

`create-next-app` already `next`, `react`, `react-dom`, TypeScript, ESLint এবং Tailwind setup করে থাকলে duplicate install প্রয়োজন নেই। Tailwind config Next.js/PostCSS integration দিয়ে generated হবে; existing config blind overwrite করা যাবে না।

### 6.4 Suggested scripts

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test"
  }
}
```

প্রজেক্টে `next lint` বা deprecated command যোগ করা যাবে না; installed Next.js version-এর current script convention follow করতে হবে।

---

## 7. Environment Variables ও Secrets

`.env.local` local development-এর জন্য; `.env.example` safe template হিসেবে commit হবে। `.env.local`, `.env.production`, `.env.*` real secrets GitHub-এ push করা যাবে না।

```env
# Browser-visible API URL; public endpoint only
NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1

# Server Component public data fetch (server-only variable; same API base by default)
SERVER_API_BASE_URL=http://localhost:5000/api/v1

NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-oauth-web-client-id.apps.googleusercontent.com

# Optional public asset configuration
NEXT_PUBLIC_SUPPORT_EMAIL=support@example.com
```

**Frontend-এ কখনো থাকবে না:** `DATABASE_URL`, `DIRECT_URL`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, raw refresh token, Stripe API secret বা backend-only email credentials।

Rules:

1. `NEXT_PUBLIC_` prefix থাকা variable browser bundle-এ expose হয়; শুধু public base URL, Google web client ID, public app URL-এর মতো safe value ব্যবহার করবে।
2. `SERVER_API_BASE_URL` Next.js server components থেকে public event fetch-এর জন্য; এটি private secret না হলেও browser-এ expose করার প্রয়োজন নেই।
3. Public env build time-এ bundle হতে পারে; deployment provider-এ `next build`-এর আগে সঠিক public API URL configure করতে হবে।
4. Env access central `shared/config/env.ts`/server-only config helper-এ validate করবে।
5. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` OAuth client ID public হতে পারে; OAuth client secret থাকলে কখনো frontend env-এ নয়।
6. Stripe Checkout Test Mode configuration শুধু Express server-এ থাকবে। Client-এ test/live Stripe secret বা webhook secret থাকবে না।

---

## 8. API Contract — Server Plan-এর সঙ্গে Exact Mapping

All requests API base-এর নিচে `/api/v1` path ধরে কাজ করবে। Example base: `http://localhost:5000/api/v1`। Server response standard envelope:

```ts
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page?: number;
    pageSize?: number;
    totalItems?: number;
    totalPages?: number;
  };
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  code?: string;
  requestId?: string;
}
```

API methods server-এর exact field/enum অনুসারে typed হবে। Endpoint/DTO server-side change হলে client contract types ও tests একসঙ্গে update করতে হবে।

### 8.1 Authentication endpoints

| Method | Endpoint         | Client use                 | Expected client behaviour                                                                      |
| ------ | ---------------- | -------------------------- | ---------------------------------------------------------------------------------------------- |
| `POST` | `/auth/register` | Register form              | role পাঠাবে না; success হলে login page/verification flow server response অনুযায়ী                |
| `POST` | `/auth/login`    | Login form                 | credentials; response `data.accessToken`, user info যদি থাকে; refresh cookie browser-এ set হবে |
| `POST` | `/auth/google`   | Google credential button   | `{ idToken }` payload পাঠাবে (Server Plan/API contract-এ এই field final করতে হবে)              |
| `POST` | `/auth/refresh`  | Auth bootstrap/interceptor | Cookie automatically include; response `data.accessToken`                                      |
| `POST` | `/auth/logout`   | Logout action              | Backend revoke; তারপর local state/cache clear                                                  |
| `GET`  | `/auth/me`       | Current user               | Authenticated user, `role`, `status` এবং public profile data                                   |

### 8.2 Event/TicketType endpoints

| Method   | Endpoint                        | Client module                                              |
| -------- | ------------------------------- | ---------------------------------------------------------- |
| `GET`    | `/events`                       | Public event listing; search/filter/sort/pagination        |
| `GET`    | `/events/:eventId`              | Public event details                                       |
| `GET`    | `/organizer/events`             | Organizer own events; status/pagination                    |
| `POST`   | `/events`                       | Organizer create draft event                               |
| `PATCH`  | `/events/:eventId`              | Organizer update own event                                 |
| `DELETE` | `/events/:eventId`              | Organizer safe delete; server refusal/cancel policy handle |
| `POST`   | `/events/:eventId/publish`      | Publish action                                             |
| `POST`   | `/events/:eventId/cancel`       | Cancel action                                              |
| `GET`    | `/events/:eventId/ticket-types` | Event ticket list                                          |
| `POST`   | `/events/:eventId/ticket-types` | Create ticket type                                         |
| `PATCH`  | `/ticket-types/:ticketTypeId`   | Update ticket type                                         |
| `DELETE` | `/ticket-types/:ticketTypeId`   | Delete/deactivate ticket type                              |

Event listing query contract (server-defined):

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

**Contract reconciliation required:** Server Plan-এর Event model field list-এ `category` স্পষ্টভাবে নেই, কিন্তু `GET /events` query example-এ `category` filter আছে। Client category filter implement করার আগে server schema/validation/API response-এ category field যোগ করা অথবা query example থেকে category বাদ দেওয়ার সিদ্ধান্ত final করতে হবে। Category option client-এ hardcode করে backend-এ nonexistent filter পাঠানো যাবে না।

### 8.3 Booking, Payment ও Ticket endpoints

| Method | Endpoint                      | Client module | Access/data scope                                            |
| ------ | ----------------------------- | ------------- | ------------------------------------------------------------ |
| `POST` | `/bookings/checkout`          | Booking       | Attendee; ticketTypeId + quantity only; returns checkout URL |
| `GET`  | `/bookings/me`                | Booking       | Current attendee booking history                             |
| `GET`  | `/bookings/:bookingId`        | Booking       | Buyer/owner Organizer/Admin according to server scope        |
| `POST` | `/bookings/:bookingId/cancel` | Booking       | Buyer and policy only                                        |
| `GET`  | `/payments/me`                | Payment       | Current attendee payment history                             |
| `GET`  | `/tickets/me`                 | Ticket        | Current attendee issued tickets                              |
| `GET`  | `/events/:eventId/tickets`    | Ticket        | Event owner Organizer/Admin                                  |
| `POST` | `/events/:eventId/check-in`   | Ticket        | Organizer own event check-in                                 |

Checkout payload:

```ts
interface CreateCheckoutPayload {
  items: Array<{
    ticketTypeId: string;
    quantity: number;
  }>;
}
```

Checkout request must include:

```text
Authorization: Bearer <access-token>
Idempotency-Key: <stable unique key for this user checkout attempt>
```

Client payload-এ `price`, `unitPrice`, `totalAmount`, `currency`, `buyerId`, `organizerId`, `paymentStatus`, `bookingStatus` পাঠানো যাবে না। Server DB থেকে price/currency/inventory resolve করবে।

Successful checkout API response expected contract:

```ts
interface CreateCheckoutResponse {
  bookingId: string;
  checkoutUrl: string;
  checkoutSessionId?: string;
}
```

যদি server-এর final response shape ভিন্ন হয়, API contract doc অনুযায়ী type update করবে; client নিজে fallback endpoint বা fake checkout URL বানাবে না।

### 8.4 Dashboard/Admin endpoints

| Method  | Endpoint                      | Client use                              |
| ------- | ----------------------------- | --------------------------------------- |
| `GET`   | `/dashboard/me`               | Role-aware dashboard real DB stats      |
| `GET`   | `/admin/users`                | Search/filter/sort/pagination all users |
| `PATCH` | `/admin/users/:userId/role`   | Role change dialog                      |
| `PATCH` | `/admin/users/:userId/status` | Block/unblock action                    |
| `GET`   | `/admin/events`               | Admin all events                        |
| `GET`   | `/admin/bookings`             | Admin all bookings                      |
| `GET`   | `/admin/payments`             | Admin all payments                      |

### 8.5 Error mapping — UI behaviour

| HTTP / code                               | User-facing behaviour                                         |
| ----------------------------------------- | ------------------------------------------------------------- |
| `400` validation error                    | Specific form field/global error দেখাবে; silently ignore নয়   |
| `401`                                     | Refresh attempt; definitive failure হলে logout/returnTo login |
| `403`                                     | Access denied; user dashboard-এ redirect বা forbidden page    |
| `404`                                     | Not found UI; event deleted/unavailable হলে listing link      |
| `409 SOLD_OUT` / `INSUFFICIENT_INVENTORY` | Availability refetch; user ticket quantity update করতে বলবে   |
| `409` state/idempotency conflict          | Server message দেখাবে; duplicate submit আবার auto-run নয়      |
| `422` business rule                       | Form summary বা action-specific message                       |
| `429`                                     | Rate-limit friendly message; retry-after থাকলে respect        |
| `5xx`, network, timeout                   | Retry UI; data loss না হয় এমন state preserve                  |

---

## 9. TanStack Query Architecture

TanStack Query হলো API/database-backed **server state**-এর single client cache। React state/Zustand শুধু local UI/auth information রাখবে।

### 9.1 Query Client

- Browser-এর জন্য single stable QueryClient instance।
- Server prefetch-এর জন্য প্রতি request-এ নতুন QueryClient; module top-level singleton নয়।
- `QueryProvider` App Router root provider chain-এ থাকবে।
- `ReactQueryDevtools` শুধুমাত্র development environment-এ render হবে।
- Query default `staleTime` feature-specific; static/current data একভাবে configure নয়।
- Query `retry`: network/5xx limited retry; validation/auth/permission (4xx) retry নয়।
- Mutation default retry `false`; booking checkout-এর retry user action + same idempotency context ছাড়া হবে না।
- Polling শুধু checkout confirmation/status-এর মতো নির্দিষ্ট workflow-এ enabled থাকবে।

Suggested configuration policy:

| Data                    | staleTime / refetch policy                                         | Notes                            |
| ----------------------- | ------------------------------------------------------------------ | -------------------------------- |
| Public event list       | 30–60 seconds initial; filter query change-এ refetch               | Search results দ্রুত update        |
| Event detail            | 15–30 seconds; checkout start-এর আগে availability refetch          | Inventory cached stale হতে পারে  |
| Auth `/me`              | Session bootstrap-এর পরে; focus refetch optional                   | Logout/block হলে clear           |
| Dashboard stats         | 30–60 seconds; key mutation-এর পরে invalidate                      | Real backend aggregate           |
| Organizer event list    | 30 seconds; Event mutation invalidate                              | Only current organizer           |
| Booking/payment history | 15–30 seconds; checkout success/webhook pending poll-এর পর refetch | Never optimistic payment success |
| Ticket detail           | 30 seconds; issued ticket after confirmation refetch               | Server authority                 |
| Admin tables            | 15–30 seconds; action success invalidation                         | Server pagination                |

### 9.2 Query key standard

Query keys module-wise factory function হবে। Example concept:

```ts
export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  events: {
    all: ['events'] as const,
    list: (params: EventListQuery) => ['events', 'list', params] as const,
    detail: (eventId: string) => ['events', 'detail', eventId] as const,
    organizerList: (params: OrganizerEventQuery) => ['events', 'organizer', params] as const,
  },
  bookings: {
    all: ['bookings'] as const,
    mine: (params: BookingListQuery) => ['bookings', 'mine', params] as const,
    detail: (id: string) => ['bookings', 'detail', id] as const,
  },
};
```

Actual project-এ booking/event/payment/ticket/admin/dashboard key আলাদা file-এ থাকবে এবং shared aggregator optional হবে। Query keys-এ filter/search/page/pageSize/status/sort params include হবে যাতে different result cache collision না করে।

### 9.3 Query invalidation matrix

| Mutation/event                         | Invalidate/refetch                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Create Event                           | organizer event list, dashboard stats, relevant event lists                                                   |
| Update Event                           | event detail, organizer event list, public event list, dashboards                                             |
| Delete/Cancel/Publish Event            | event detail/list, organizer list, admin event list, dashboard                                                |
| Create/Update/Delete TicketType        | event ticket types, event detail/availability, organizer event detail                                         |
| Create Checkout                        | booking detail/history, booking dashboard; ticket availability after create; do not mark paid                 |
| Webhook success (observed via polling) | booking detail, attendee bookings/payments/tickets, attendee & organizer dashboard, event availability        |
| Cancel Booking                         | booking detail/history, payment status if server updates, ticket availability only after server says released |
| Check-in                               | ticket query, event check-in list, organizer dashboard                                                        |
| Admin role/status change               | admin users list/detail; auth `/me` if actor's own role/status changes; session clear if current user blocked |

### 9.4 TanStack Query + Next.js SSR rules

- Public event list/details-এর prefetch `src/app/(public)/.../page.tsx` Server Component করতে পারে।
- Server QueryClient তৈরি করে `prefetchQuery` করে `dehydrate()` + `HydrationBoundary` দিয়ে client component hydrate করবে।
- Server prefetch API call browser Axios instance-এর ওপর depend করবে না; server-only fetch helper ব্যবহার করবে।
- `SERVER_API_BASE_URL` থেকে public event endpoint call হবে। Response non-OK হলে page-level error/empty UI policy থাকবে; secret header থাকবে না।
- Authenticated dashboard prefetch প্রথম version-এ করা হবে না; browser memory access token Server Component-এ available নয়।
- Public data-তে `revalidate`/cache policy intentional হবে; inventory/detail-এর fresh availability refetch client-এ হবে।
- Browser QueryClient module-level singleton হতে পারে; Server QueryClient module-level singleton নয়।

---

## 10. Central Axios Client ও Auth Refresh

Reference Mess client-এর centralized Axios pattern অনুসরণ করতে হবে, তবে new system-এর প্রয়োজন ছাড়া tenant header/push/session logic copy করা যাবে না।

### 10.1 Axios responsibilities

`shared/lib/axios.ts`:

- `baseURL = NEXT_PUBLIC_API_BASE_URL`।
- `withCredentials: true` — refresh cookie attach করার জন্য।
- request timeout (যেমন 15 seconds) ও JSON headers।
- request interceptor: memory Auth Store থেকে access token নিয়ে `Authorization` header যোগ করবে।
- response interceptor: 401 হলে refresh flow; original request একবার retry।
- auth endpoints login/register/refresh/logout/google-এ recursive refresh করবে না।
- `AbortSignal` API method পর্যন্ত pass করবে; query cancel support করবে।

### 10.2 Refresh concurrency rules

1. `refreshAccessToken()` single shared promise/lock ব্যবহার করবে।
2. একাধিক 401 simultaneous হলে একবারই `/auth/refresh` call হবে।
3. Refresh success হলে current memory token update; queued request retry করবে।
4. Original request `_retry` flag দিয়ে একবারের বেশি retry হবে না।
5. Refresh `401` হলে session clear; network/5xx হলে forced logout নয় — request fail/recoverable error।
6. `/auth/refresh` নিজে interceptor loop-এ পড়বে না।
7. Logout চলাকালে outstanding refresh বা stale response নতুন token restore করতে পারবে না — auth generation/session guard রাখতে হবে।

### 10.3 Auth store design

Zustand store-এ minimal fields:

```ts
interface AuthState {
  accessToken: string | null; // memory only; no persist middleware
  user: CurrentUser | null;
  isInitialized: boolean;
  isAuthenticated: boolean;
  setAccessToken: (token: string | null) => void;
  setUser: (user: CurrentUser | null) => void;
  setInitialized: (value: boolean) => void;
  clearSession: () => void;
}
```

`persist` middleware/localStorage/sessionStorage ব্যবহার করা যাবে না। User object-ও unnecessary sensitive fields ছাড়া minimal public profile হবে। Auth bootstrap-এর temporary retry state store বা provider-এর local state-এ থাকতে পারে।

### 10.4 Auth Provider sequence

- `QueryProvider` mount হওয়ার পর `AuthProvider` session bootstrap চালাবে।
- `POST /auth/refresh` → access token memory store।
- `GET /auth/me` query/fetch → user/role set।
- Bootstrap pending: `InitPageLoader`।
- Definitive unauthenticated: state initialized, public pages continue; private guard login redirect করবে।
- Temporary network/server error: full app block করার বদলে recoverable retry panel; public pages usable রাখতে হবে।
- Logout/blocked: QueryClient private cache clear, store clear, safe route navigation।

### 10.5 Google login flow

1. `GoogleOAuthProvider`-এ `NEXT_PUBLIC_GOOGLE_CLIENT_ID` configure হবে।
2. Google button থেকে credential/ID token নেওয়া হবে।
3. Client JWT decode করে identity/role trust করবে না; ID token backend-এ পাঠাবে।
4. `POST /auth/google` backend Google signature/audience/issuer/expiry/email verified check করবে।
5. Server response `accessToken`/user/session same normal login path-এ normalize হবে।
6. `Auth Store` token memory-তে save; `GET /auth/me` দিয়ে role verify; then dashboard route।
7. Google UI error/cancel/loading states থাকবে।

**Contract note:** Server Plan-এ Google ID token body property explicit ছিল না; implementation শুরুর আগে `{ idToken: string }` field client ও server-এর shared API contract-এ finalize করতে হবে।

---

## 11. UI/UX & Design System Plan

Hiring Task-এ UI responsive হতে হবে। Design clean, consistent ও demo-তে explain করা সহজ হবে। Design assets/branding project-specific হবে; tutorial clone বা generic admin template-এর raw copy নয়।

### 11.1 Main public screens

- Home page: hero section, featured/upcoming events, categories (category backend-supported হলে), clear CTA।
- Event listing: search, city/date filters, sort dropdown, paginated grid, reset filters।
- Event details: cover/placeholder, title, date/time/timezone, venue, description, organizer, ticket type options, availability ও booking CTA।
- Login/Register: clear form, Google login, password visibility, inline field errors, loading states।
- Checkout success/cancel: booking/payment processing status explain; server data-driven result।

### 11.2 Dashboard UI

Shared dashboard shell:

- Responsive sidebar (desktop expanded/collapsible; mobile drawer)।
- Role-specific navigation map।
- Header with breadcrumb, account menu, logout।
- Main content area with page title, description/action toolbar।
- Consistent StatsCard, DataTable, filter bar, StatusBadge, confirmation dialog।

Role-specific:

- Attendee: booking/payment overview, upcoming tickets, recent bookings।
- Organizer: own event totals, tickets sold, confirmed bookings, gross captured revenue by currency, upcoming events, event quick actions।
- Admin: users/active/blocked counts, role distribution, events/bookings/payments totals, recent payments/activity।

### 11.3 UI state coverage

প্রতিটি listing/details/dashboard/mutation-এ relevant state:

- Initial loading skeleton/spinner।
- Background refetch indicator (stale data hide না করে)।
- Empty state with next-action link/button।
- Error state with retry action ও human-readable message।
- 401/403/404/409 specific state।
- Form validation field error, server validation error, submission pending।
- Disabled submit while mutation pending; duplicate click prevention।
- Optimistic update only safe low-risk UI action-এ; payment success/status, inventory available/sold, role/block state-এ server confirmation ছাড়া optimistic success নয়।

### 11.4 Responsive/accessibility requirements

- Mobile (320px–767px), tablet (768px–1023px), desktop (1024px+) verify।
- Tables mobile-এ responsive card/list বা horizontal scroll with clear labels।
- Form label, keyboard focus, error aria attributes, semantic buttons/links।
- Color alone দিয়ে status বোঝানো যাবে না; text label থাকবে।
- Modal focus trap/escape/return focus support করবে।
- Images `next/image` এবং safe `remotePatterns` config; unknown host wildcard নয়।
- Loading skeleton layout shift কমাবে।

---

## 12. Feature Implementation Details

### 12.1 Public Event Discovery

**Pages:** `/`, `/events`, `/events/[eventId]`।

- `GET /events` server-side query params support করবে: `search`, `city`, `from`, `to`, `sortBy`, `sortOrder`, `page`, `pageSize`; `category` final backend schema অনুযায়ী।
- Search input debounce হবে (প্রায় 300–500ms); debounced value URL search params-এ sync হবে।
- Browser back/forward করলে URL state থেকে filters restore হবে।
- Pagination server-side; frontend array slice করে fake pagination করবে না।
- Sort field allowlisted backend options থেকে UI select করবে।
- Event card-এ server response fields only; availability/price snapshot stale হতে পারে, checkout server আবার verify করবে।
- Public page SEO metadata title/description generate করবে; not-found event `notFound()`/404 UI।
- Event list/detail loading/error/empty states থাকবে।

**Acceptance:** Search/filter/date/sort/page state reload এবং URL copy করলে একই result state আসে; invalid filter clean handling; public user draft event পায় না।

### 12.2 Organizer Event CRUD

**Pages:** Organizer event list, create, details, edit, publish/cancel/delete actions।

- `EventForm` create/update share করবে; Zod schema server field constraints mirror করবে।
- Required fields server schema অনুযায়ী: title, description, venue, city, startsAt, endsAt, timezone; category/imageUrl শুধু API model-supported হলে।
- Event create default draft; publish-এর আগে ticket type থাকা দরকার — backend rule error UI-তে map হবে।
- Edit page detail query prefill করে form load করবে।
- Delete click confirmation dialog ছাড়া হবে না। Server 409/history restriction দিলে error + cancel/archive option show করবে।
- `publish`, `cancel` dedicated mutation endpoint; generic status `PATCH` নয়।
- Owner Organizer-ই button দেখবে; non-owner API 403 হলে UI Access Denied দেখাবে।
- Success-এ event detail/list/dashboard cache invalidate হবে।

**Acceptance:** Organizer Event create/read/update/delete flow কাজ করে; दुसरे Organizer-এর event access UI ও API—দুই জায়গায় reject হয়; unsafe delete হলে historical record হারায় না।

### 12.3 TicketType CRUD

- Event owner event details-এর ticket tab থেকে ticket type add/edit/deactivate/delete করবে।
- Form fields: name, description, priceAmount, currency, totalQuantity, salesStartAt, salesEndAt, isActive (server schema অনুযায়ী)।
- Amount server minor units integer ব্যবহার করে; UI currency display helper ব্যবহার করবে। Form input human currency (যেমন 12.50) থেকে minor unit conversion deterministic হবে; float arithmetic avoid করতে decimal string parser ব্যবহার করা ভালো।
- Sold/reserved quantity user-editable নয়; UI শুধু read-only stats দেখাবে।
- Capacity কমালে server `409`/`422` দিলে error দেখাবে; frontend দিয়ে force update হবে না।
- Sold/reserved history থাকলে delete button deactivate action-এ map হতে পারে; server response অনুযায়ী label।
- Mutation success-এ event detail/ticket types/organizer list cache invalidate হবে।

**Acceptance:** Organizer অন্তত Event ও TicketType—দুটি resource-এর full CRUD UI দিয়ে operate করতে পারে; price/capacity rules server-এর সঙ্গে consistent।

### 12.4 Ticket Selection ও Checkout

**Flow:**

1. Attendee event detail open করবে।
2. TicketType-এর availability ও sale window দেখাবে।
3. Quantity selector 0..server per-booking cap-এর মধ্যে validate হবে; max cap initial config UI-তে mirror হলেও backend final enforcement।
4. Checkout summary client-side displayed price থেকে estimate দেখাতে পারে; API payload-এ price/total পাঠাবে না।
5. Checkout button disabled while pending; request `Idempotency-Key` পাঠাবে।
6. API response `checkoutUrl` পেলে only that allowlisted HTTPS URL-এ redirect করবে; returned value schema/host check policy থাকতে হবে (production Stripe Checkout domain) এবং arbitrary user-supplied URL open হবে না।
7. Network timeout হলে automatic new booking key generate করে repeat নয়; status/booking state resolve করার UX server API contract অনুযায়ী।
8. Sold out/inventory conflict হলে availability refresh ও quantity reset/adjust prompt।

**No frontend payment logic:** Card input collect করা যাবে না; payment amount/status client set করবে না; button click-এ booking confirmed বলে দেখানো যাবে না।

**Acceptance:** Browse → details → choose ticket → checkout URL → Stripe Test Checkout redirect complete; client user price tamper করে server total বদলাতে পারে না।

### 12.5 Stripe Success/Cancel Return

Server configured `success_url`/`cancel_url` frontend routes-এ return করবে। Client Stripe webhook handle করবে না — webhook কেবল Express backend handle করবে।

**Success page:**

- Query param `bookingId` এবং optional `session_id` থেকে booking reference নেবে; server API-এর authenticated booking details/status fetch করবে।
- `PENDING_PAYMENT` বা payment processing থাকলে `useQuery`/polling interval (যেমন 2–3 sec) সীমিত সময়ের জন্য enable হবে।
- `CONFIRMED` + payment `SUCCEEDED` হলে success display; booking ID, tickets CTA, payment status show।
- `EXPIRED`, `CANCELLED`, `PAYMENT_REVIEW`, `FAILED` হলে correct non-success message ও support/action link।
- Polling terminal state-এ stop; max polling window শেষে “Still processing — refresh status” UI থাকবে।
- `session_id` browser query parameter payment proof নয়; UI status শুধুমাত্র backend response থেকে।

**Cancel page:**

- Stripe cancel return মানেই booking database `CANCELLED` নয়। Server webhook/expiry job processing শেষ না হওয়া পর্যন্ত pending থাকতে পারে।
- Booking status fetch করে “payment not completed / reservation may expire” notice; ticket release success দাবি করবে না।
- User event detail/history-এ ফিরে যেতে পারবে।

**Acceptance:** Manual success URL open করলে paid confirmation দেখায় না; webhook processing delay UI-তে processing state দেখায়; terminal status এ polling stop।

### 12.6 Attendee Booking, Payment & Ticket History

- `/attendee/bookings`: own bookings server pagination/filter/status; booking date, amount/currency, payment status, booking status।
- `/attendee/bookings/[bookingId]`: backend ownership scope, booking items snapshot, payment summary, issue details।
- `/attendee/payments`: own payment attempts, provider, status, amount/currency, createdAt; sensitive Stripe internal IDs end-user UI-তে expose করার দরকার নেই।
- `/attendee/tickets`: only issued tickets; ticket code, event, ticket type, date, status।
- QR component only server-issued `ticketCode`/secure payload থেকে generate/render; internal database ID, email, access token QR-এ encode নয়।
- Unpaid/expired booking-এর ticket card show করা যাবে না যদি backend ticket endpoint-এ না থাকে।
- Cancel action থাকলে confirmation, refund pending/refunded state এবং policy message backend response অনুযায়ী।

**Acceptance:** Attendee নিজের booking/payment/tickets দেখতে পারে; অন্য user-এর ID route-এ বসালে server 404/403 এবং frontend leak করে না।

### 12.7 Organizer Dashboard & Event Management

- `/organizer/dashboard`: server `/dashboard/me` response থেকে event counts, sold tickets, confirmed booking count, captured gross revenue by currency, upcoming events, recent bookings।
- `/organizer/events`: own event list, status filter, pagination, create CTA।
- Event detail: ticket types, available/reserved/sold counts as server exposes, event sales/bookings।
- `/organizer/events/[eventId]/bookings`: only own event booking list; optional status/date filters if endpoint supports query।
- Check-in UI: ticket code manual input (baseline) and server `POST /events/:eventId/check-in`; successful check-in one time only; used/invalid/wrong-event response display। Camera QR scanning optional bonus library; server endpoint still source of truth।
- Revenue total currency-wise; USD + BDT এক numeric total হিসেবে যোগ করা যাবে না।
- Dashboard stats cached; event/booking/check-in mutation after invalidation।

**Acceptance:** Organizer A অন্য Organizer B-এর event/booking/ticket/check-in data দেখতে বা mutate করতে পারে না; stats API data থেকে আসে।

### 12.8 Admin Dashboard & User Management

**Admin Users page:**

- Server pagination/search `name/email`, role filter, status filter, allowlisted sort।
- Table columns: name, email, role, account status, createdAt, actions। Password/hash/token fields কখনো display নয়।
- Role change dialog `ATTENDEE`/`ORGANIZER` allowed options; `ADMIN` elevation/demotion button only if server policy explicitly supports it; last-admin/self-demotion error map।
- Block/unblock confirmation dialog; block করলে active session invalidation message; current admin নিজেকে block করতে পারবে কি না server policy।
- After change invalidate admin user list, relevant dashboard, current-user query if actor/target same।

**Admin Events/Bookings/Payments:**

- All record list with server pagination/filter/sort where APIs support.
- Payment table status/amount/currency/date/reference; captured vs refunded label; no card number/secret/payment method sensitive data।
- Payment history success state backend-verified only।
- Admin `PAYMENT_REVIEW` status দেখতে পারবে; client নিজে booking/payment status resolve করবে না।

**Acceptance:** Admin tasks work; Attendee/Organizer direct route access gets forbidden; backend rejects APIs even if browser role state is manually edited।

---

## 13. Server DTO ও Client Types

Client DTO আলাদা রাখতে হবে; Prisma generated types সরাসরি import নয়। Server API contract-এর field names/casing exact হবে। Suggested core types:

```ts
export type UserRole = 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'BLOCKED';
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'PAYMENT_REVIEW';

export type PaymentStatus =
  'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'REFUND_PENDING' | 'REFUNDED';

export type TicketStatus = 'ACTIVE' | 'USED' | 'CANCELLED';
```

**Important:** Server enum `PaymentStatus` ও `BookingStatus` exact final names/values freeze হওয়ার পর client types update করতে হবে। Server Plan-এর Booking state machine-এ `PAYMENT_REVIEW` আছে, কিন্তু initial enum bullet list-এ এটি omitted — server schema/contract finalize করার সময় enum-এ add করতে হবে, অথবা explicit mapping define করতে হবে। Client ওই reconciliation ছাড়া status silently map করবে না।

### 13.1 DTO separation

- `CurrentUser`: id, name, email, avatar? (if server returns), role, status।
- `EventSummary` vs `EventDetail` পৃথক type।
- `TicketType` amount/currency/availability fields exact API response।
- `BookingListItem`, `BookingDetail`, `CreateCheckoutPayload`, `CreateCheckoutResponse` আলাদা।
- `PaymentListItem` server exposes fields only।
- `IssuedTicket` server issued ticketCode/ticket status/related event fields।
- `DashboardStats` union/role keyed response; server response exact shape আগে lock করতে হবে।
- `PaginatedResponse<T>` response envelope-এর `data` ও `meta` structure mirror করবে।

### 13.2 API contract documentation

Server Plan-এর alongside shared `docs/API-CONTRACT.md` final করতে হবে, যাতে client এবং server teams একই reference নেয়। At minimum:

- Request/response sample per endpoint।
- Query param names + type + defaults + max page size।
- Role/ownership requirement।
- Error codes (`SOLD_OUT`, `INSUFFICIENT_INVENTORY`, etc.)।
- Auth cookie/CORS/CSRF contract।
- Checkout response + success/cancel URL format।
- Enum final values।

Client শুরু করার আগে server-এর Phase 0 deliverable/API contract review করতে হবে; অনুমান করে endpoint/property বানানো যাবে না।

---

## 14. State Management: TanStack Query vs Zustand vs Component State

| State                              | কোথায় থাকবে                                                 | Example                                                           |
| ---------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| Backend/API state                  | TanStack Query                                              | Events, TicketTypes, Bookings, Payments, Users, Dashboard         |
| Auth token + current user snapshot | Zustand memory store + `/auth/me` query authoritative fetch | access token, auth initialization, current user                   |
| UI state                           | component `useState` or small Zustand UI store              | Sidebar open, modal open, theme, selected tab                     |
| URL state                          | Next `searchParams` / router navigation                     | Event search, filters, page, sort, admin table filters            |
| Form state                         | React Hook Form                                             | Event form, ticket type, login, registration                      |
| Checkout idempotency attempt       | Checkout component/hook state/ref                           | same attempt retry uses same key; new intentional attempt new key |

**Do not:** event list/bookings/payment state Zustand-এ mirror করা; page query result manually global state-এ copy করা; URL filters এবং local duplicate filters out of sync রাখা; payment status optimisticভাবে `SUCCEEDED` set করা।

---

## 15. Testing Strategy

### 15.1 Unit tests

- Auth redirect safe path parser / external URL rejection।
- Role route map / landing destination।
- Query key factory deterministic result।
- Event filter query serialization/debounce helper।
- Money formatting/minor-unit formatting (float errors নয়)।
- Booking status mapping and terminal-polling logic।
- Checkout idempotency key lifecycle helper।
- API error-to-form/toast mapping।

### 15.2 Component tests

- Login/Register validation, disabled pending state, Google error/success callbacks।
- EventSearch/EventFilters URL updates।
- EventCard/TicketType display with no price trust mutation।
- EventForm/TicketTypeForm server field error rendering।
- AuthGuard bootstrap/loading/unauth/role mismatch states।
- Dashboard skeleton/empty/error/real stats states।
- Admin user role/status dialog confirmation and disabled action states।
- Checkout button duplicate click prevention; API error handling।
- Success page pending → confirmed/expired transitions using fake timers/query mock।

### 15.3 API/integration tests

MSW or test API mocks for:

- 401 → one refresh → original request success।
- Concurrent 401 requests → one refresh request।
- Refresh definitive failure vs temporary network failure distinction।
- Logout clears token + private Query cache।
- Event list query params and pagination response।
- Organizer event/ticket CRUD mutation invalidation।
- Booking checkout body excludes price/buyerId and includes idempotency header।
- Payment processing polling terminal states stop।
- Admin role/block mutation invalidation and error states।

### 15.4 Playwright E2E — critical hiring flows

1. Public visitor home → event listing → search/filter → event details।
2. Attendee registration (or seeded login) → dashboard landing।
3. Google login flow smoke test with controlled mock where real Google OAuth cannot run in CI।
4. Attendee select ticket → Stripe Test Checkout hosted redirect (manual smoke test or provider test strategy) → return URL → webhook-driven booking status confirms।
5. Failed/expired checkout return never displays paid success incorrectly।
6. Attendee booking/payment/ticket history only own data।
7. Organizer creates event → adds ticket type → updates → publishes → delete/deactivate policy。
8. Organizer A cannot access Organizer B resource।
9. Admin users list → role change → block/unblock → Admin payments list।
10. Private route browser reload → cookie refresh → correct role dashboard; no blank page or permanent loader।
11. Mobile viewport public browsing and dashboard navigation।

### 15.5 Quality gates

Every phase must pass:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

E2E relevant phase/PR অনুযায়ী চালাতে হবে। CI green না হলে phase complete বলা যাবে না।

---

## 16. Implementation Phases — Full Client Sequence

Client phases server plan-এর dependency ধরে সাজানো হয়েছে। Server phase আগে complete/contract-ready হলে client phase শুরু হবে। কিছু public UI parallel-এ তৈরি করা যাবে, কিন্তু API integration fake endpoint দিয়ে করা যাবে না।

### Phase 0 — Requirement Lock & Client/Server Contract Alignment

**কাজ:**

- Role matrix, role landing, route map final।
- Server Plan/API contract, enums, endpoint path, response shapes review।
- Google login request field (`idToken`) final।
- Checkout response (`bookingId`, `checkoutUrl`, optional `checkoutSessionId`) final।
- Stripe return URL format (`bookingId`, optional `session_id`) confirm।
- Event `category` query/model mismatch resolve।
- Booking `PAYMENT_REVIEW` enum mismatch resolve।
- Cookie domain/CORS/CSRF deployment strategy lock।
- Design reference/moodboard, component inventory, responsive breakpoints define।

**Deliverables:** `docs/CLIENT-ROUTES.md`, `docs/CLIENT-API-MAPPING.md`, `docs/UI-FLOW.md`, updated API contract issues list।

**Acceptance:** No unresolved critical endpoint/enum/payload mismatch; all three roles and primary user journeys documented।

### Phase 1 — Next.js Bootstrap & Tooling

**কাজ:**

- Next.js App Router + TypeScript + Tailwind project create।
- Strict TypeScript, import alias, ESLint, Prettier configuration।
- `src/app`, `src/modules`, `src/shared`, `src/services` structure create।
- Global font, globals.css, base color tokens, metadata/icon।
- `.env.example`, env config validation, `.gitignore` review।
- Basic root layout + providers skeleton + not-found/error/loading boundary।
- Scripts: dev/build/start/lint/typecheck/test।

**Acceptance:** Dev/build success; invalid required public API env catches configuration; no React Router installed; App Router route loads; first small commit pushed।

### Phase 2 — Shared API Types, Axios Client & Query Infrastructure

**কাজ:**

- API response/error/pagination/user/role types।
- API endpoint constants matching Server Plan।
- Central Axios instance; `withCredentials`, timeout, JSON headers, AbortSignal।
- QueryClient defaults, browser QueryProvider, devtools development-only।
- Server-only public fetch helper for event listing/details।
- Shared query key naming convention and common error/toast helper।
- `ApiError` extractor for message/code/requestId and 400 field errors।

**Acceptance:** Mock `/health`/public API request succeeds; query cache works; server QueryClient request scope isolated; error message consistent; no secrets in client bundle।

### Phase 3 — Shared UI Foundation & App Shell

**কাজ:**

- Button, Input, Select, Textarea, Modal/Dialog, Badge, Table base components।
- FormInput/FormSelect integrated with React Hook Form।
- PageLoader, InitPageLoader, Skeleton, EmptyState, ErrorState।
- PublicHeader/Footer, DashboardShell, DashboardSidebar/Header, Breadcrumb।
- Responsive drawer + role navigation configuration (role link map only)।
- Toast provider and global error fallback।
- Keyboard/focus/aria basics।

**Acceptance:** Demo shell all device sizes-এ usable; shared components typed/reusable; loading/empty/error states available; feature code duplicate primitive তৈরি করে না।

### Phase 4 — Authentication: Email/Password + Session Restore

**কাজ:**

- Auth DTO, Zod schemas, Auth API methods।
- Zustand memory-only Auth Store; no persist।
- AuthProvider bootstrap: refresh → me → user/role।
- Axios refresh single-flight interceptor and retry once।
- Login/Register forms; password show/hide; server error mapping।
- Logout mutation, query cache clear।
- AuthGuard and safe `returnTo` handling।
- Temporary network error vs definitive 401 distinction।

**Acceptance:** Register/login/logout; access token localStorage-এ নেই; page refresh-এর পরে valid cookie থাকলে session restore; bad session login page-এ redirect; network error হলে false logout নয়।

### Phase 5 — Google Login + Account Session Integration

**কাজ:**

- `GoogleOAuthProvider` root/auth layer-এ configure।
- Google button credential success/error/loading UI।
- `idToken` API backend-এ পাঠানো।
- Same auth normalization/store flow reuse।
- Google failure, cancelled popup, wrong audience/error states।
- Google + email login same user dashboard routing।

**Acceptance:** Valid test Google login backend থেকে session issue করে; client নিজে token validity/role decide করে না; invalid token backend error UX।

### Phase 6 — Role Guards, Dashboard Routing & Navigation

**কাজ:**

- `roleLandingMap` for ATTENDEE/ORGANIZER/ADMIN।
- `/dashboard` role dispatcher page/redirect।
- Attendee/Organizer/Admin layouts + `AuthGuard` + `RoleGuard`।
- Role-specific menus, breadcrumb, forbidden page।
- Login `returnTo` validation + role mismatch fallback।
- Reload private route auth bootstrap handling।

**Acceptance:** All roles login করে correct dashboard পায়; wrong-role direct URL forbidden/redirect; manually client store role বদলালেও backend API unauthorized; page reload breaks না।

### Phase 7 — Public Landing & Event Discovery

**কাজ:**

- Home/landing page sections।
- Event API + query hooks + query keys।
- `/events` Server Component SSR prefetch + HydrationBoundary।
- EventCard/Grid/Search/Filters/Sort/Pagination components।
- URL-driven search/filter/sort/page + debounce।
- `/events/[eventId]` public detail page + metadata।
- Category filter only after server mismatch resolution।
- Loading/empty/error/not-found state।

**Acceptance:** Real backend events render; server-side search/filter/sort/pagination works; reload/URL sharing preserves query; only published events visible; SSR public cache is safe।

### Phase 8 — Organizer Event Management CRUD

**কাজ:**

- Organizer event API methods/hooks/query keys/invalidation।
- `/organizer/events` listing + status filter + pagination।
- Event create/update shared React Hook Form + Zod schema।
- Event details/edit page।
- Publish/cancel/delete confirmation actions।
- API 409/403/404 mapping; ownership failure messages।
- Event list/detail/dashboard/public list cache invalidation।

**Acceptance:** Organizer full Event CRUD flow completes; server owner restrictions respected; unsafe delete/cancel rules shown; all mutations typechecked/tested।

### Phase 9 — TicketType Management CRUD

**কাজ:**

- TicketType DTO/API/hooks/query keys/invalidation।
- Event ticket tab/list।
- Create/update/deactivate/delete forms/actions।
- Currency/minor unit formatter/parser।
- Sold/reserved/available read-only quantities।
- Capacity/price/sales window server errors display।
- No ticket price/capacity optimistic mutation।

**Acceptance:** Event + TicketType—two full CRUD resources operate; server inventory/business constraint error accurately handled; historical booking snapshots UI-তে current price দিয়ে overwrite হয় না।

### Phase 10 — Booking Checkout UI & Idempotent Request

**কাজ:**

- Ticket quantity selector + booking summary।
- TicketType sale window/availability display।
- Checkout schema (ticketTypeId + quantity only)।
- Stable idempotency key per intentional checkout attempt।
- `POST /bookings/checkout` mutation।
- Pending state/duplicate click disable/network timeout handling।
- Sold out/insufficient inventory API conflict → refetch availability।
- Returned `checkoutUrl` safe redirect।

**Acceptance:** Attendee ticket selection থেকে Stripe Checkout URL-এ যায়; request body-তে user price/amount নেই; accidental double click duplicate booking তৈরি করে না; no fake paid success।

### Phase 11 — Stripe Return Pages & Webhook-Driven Status

**কাজ:**

- Checkout success/cancel route UI।
- Booking detail/status query by server contract।
- Controlled polling while status pending/payment processing।
- Confirmed/failed/expired/cancelled/payment review result states।
- Terminal status/timeout-এ polling বন্ধ।
- Browser session id/URL query parameter payment proof হিসেবে ব্যবহার না করা।
- Booking/payment/ticket/dashboard cache invalidation/refetch।

**Acceptance:** Stripe success redirect-এর পর webhook late হলেও processing UI কাজ করে; backend `CONFIRMED` না দিলে success ticket UI দেখায় না; cancel return booking release claim করে না।

### Phase 12 — Attendee Booking, Payment & Ticket History

**কাজ:**

- My Bookings list/detail; filter/pagination।
- Booking status/payment status labels।
- My Payments list।
- My Tickets list/detail।
- Ticket QR component server-issued secure code/payload দিয়ে।
- Cancel/refund pending state action if backend endpoint policy supports।
- Ownership-denied/not-found UI।

**Acceptance:** Attendee real DB booking/payment/ticket history sees; only own data; QR payload sensitive internal data leak করে না; unpaid booking ticket issue হয়েছে বলে দেখায় না।

### Phase 13 — Organizer Dashboard, Bookings & Check-in UI

**কাজ:**

- Organizer `/dashboard/me` stats view + chart।
- Own event list/detail/ticket sales summary।
- Own event booking list/pagination।
- Event check-in form; manual ticket code input।
- Used/invalid/wrong event/conflict/success statuses।
- Check-in mutation invalidation।
- Revenue currency-wise display; pending payments excluded from revenue।

**Acceptance:** Organizer dashboard real backend stats; only own events/bookings; duplicate check-in is rejected and UI accurately reflects server state।

### Phase 14 — Admin Dashboard & User/Platform Management

**কাজ:**

- Admin dashboard stats/charts।
- Admin Users table search/filter/sort/pagination।
- Role change dialog + confirm + backend error handling।
- Block/unblock dialog + success/error।
- Admin events/bookings/payments pages।
- Payment status/amount/currency/date filters।
- Admin query invalidation + current session protection।

**Acceptance:** Admin all platform data views; role and block operations work; non-admin cannot use UI or API; last-admin/self-block errors handled; admin payment overview only real records।

### Phase 15 — Profile, Notifications & UX Polish (Backend Contract অনুযায়ী)

**কাজ:**

- Profile display/edit only if backend `GET/PATCH /users/me` confirmed।
- Basic booking/payment confirmation notices if server sends data/notification API।
- Accessibility, mobile nav, skeleton, empty/error, toast refinement।
- Responsive tables/charts/QR card।
- Event images `next/image` safe config; image uploader only if backend upload endpoint exists।
- Theme switch only if time permits; not at cost of mandatory task।

**Acceptance:** No mock API; every displayed field backend response or clearly static explanatory content; no incomplete placeholder action।

### Phase 16 — Automated Testing, Security & Performance Review

**কাজ:**

- Auth refresh concurrency, private route reload, returnTo security tests।
- Organizer cross-resource attempt and Admin role UI tests।
- Event/Ticket CRUD validation and query invalidation tests।
- Checkout payload/idempotency/duplicate submit tests।
- Stripe return polling state tests।
- Booking/payment/ticket ownership views tests।
- Responsive Playwright tests।
- Accessibility keyboard/focus review।
- Bundle size/lazy load dashboard chart/table if helpful।
- `npm run typecheck`, lint, test, build, e2e।

**Acceptance:** Critical flows pass; no private data shared in SSR cache; tokens never persist in browser storage; no secret in JS bundle; no console/runtime errors in normal flows।

### Phase 17 — Production Deployment & Backend Integration Verification

**কাজ:**

- Next.js host (Vercel/compatible Node host) deploy।
- `NEXT_PUBLIC_API_BASE_URL`, `SERVER_API_BASE_URL`, `NEXT_PUBLIC_APP_URL`, Google Client ID configure।
- Same-site custom domain recommendation apply; otherwise cross-site cookie policy test।
- Express CORS exact frontend origin + credentials; cookie domain/sameSite/secure set with server config।
- Production Google OAuth origin/redirect configuration review।
- Backend `FRONTEND_URL` success/cancel route point to deployed Next app।
- Stripe Test Mode success/cancel URL return live client।
- Browser inspect cookies/Network/401 refresh/credentials; never expose access/refresh secret۔
- Test private route reload after deployment, deep link, 404, static images।
- Production build/runtime logs and error monitoring।

**Acceptance:** Client/server live; login/register/Google login works; refresh cookie persists per deployment policy; direct private URL/reload restores; Stripe Test checkout returns to live site and webhook status updates from server।

### Phase 18 — README, Demo Accounts & Hiring Submission

**Client README must include:**

- Project problem/overview and client responsibilities।
- Next.js App Router, TypeScript, Tailwind, TanStack Query, Axios, Zustand packages।
- Public pages, role dashboards and role-specific features।
- Client live link, server live link, client/server GitHub repository links।
- Local setup, package manager, Node version compatibility, env variable sample (secrets excluded)।
- API base configuration and CORS/cookie notes।
- Authentication storage rationale: access token memory-only; refresh token Express-set HttpOnly cookie; why not localStorage।
- Stripe Checkout is hosted by Stripe Test Mode; backend webhook verifies paid state; client success URL not proof of payment।
- Test login credentials for Attendee, Organizer, Admin (seed accounts only; never real password/secret)।
- One UI/architecture design decision and why (e.g. TanStack Query for API state, Zustand for small client state)।
- Known limitations/bonus features।

**Acceptance:** Fresh clone install/build works; README setup instructions reproducible; all role demo credentials tested; live links open; no `.env` or secret committed।

---

## 17. Recommended Commit Sequence

Commit must reflect actual completed work; use small meaningful commits instead of one giant commit.

```text
chore(client): initialize nextjs app router typescript project
chore(client): add env validation and shared app configuration
feat(client): add axios api client and tanstack query provider
feat(client): build shared ui feedback and dashboard shell
feat(auth): add memory-only jwt session bootstrap and refresh flow
feat(auth): add email password login and registration forms
feat(auth): integrate google identity credential flow
feat(auth): add role guards dashboard redirects and navigation
feat(events): add public event discovery search filters and pagination
feat(events): implement organizer event crud and publish workflow
feat(ticket-types): implement organizer ticket type crud forms
feat(bookings): add attendee ticket selection and idempotent checkout
feat(payments): add stripe return status polling pages
feat(tickets): add booking payment history and issued ticket qr
feat(organizer): add sales dashboard bookings and check-in ui
feat(admin): add user management and platform payment dashboard
 test(client): add auth booking dashboard and admin e2e coverage
chore(client): finalize responsive ui deployment and readme
```

---

## 18. Suggested End-to-End Demo for Hiring Task

1. Public visitor home page open করবে; responsive event card দেখবে।
2. `/events`-এ search, city/date filter, sort ও page navigation দেখাবে।
3. Event details open করে ticket tiers, price/currency, available quantity দেখাবে।
4. Attendee email/password register/login অথবা Google login করবে।
5. Login success-এর পরে `/attendee/dashboard`-এ যাবে।
6. Attendee 2টি ticket select করে Checkout click করবে।
7. Browser Stripe Test Checkout page-এ redirect হবে; frontend card data handle করবে না।
8. Payment success-এর পরে success page প্রথমে processing দেখাতে পারে; backend webhook verify করে booking `CONFIRMED` করলে UI success দেখাবে।
9. Attendee booking/payment history এবং issued ticket/QR দেখবে।
10. Organizer login করে own dashboard; Event create, update, TicketType create/update, publish দেখাবে।
11. Organizer sales/booking overview ও manual ticket check-in show করবে।
12. Admin login করে total stats, all users, role change, block/unblock, all payments দেখবে।
13. Blocked user পুরোনো token দিয়ে private API access করতে পারবে না।
14. Event page বা dashboard reload করলে private route/session restore কাজ করবে।
15. Mobile viewport-এ event browsing ও dashboard menu show করবে।

---

## 19. Teaching Video-এর জন্য Client-side Demonstration Ideas

Server Plan-এর recommended theory topic `Stripe Webhook + Atomic Ticket Reservation (No Overselling)` একই concept-এর client contribution explain করার জন্য:

- Video 1: Frontend থেকে checkout request কীভাবে server-এ যায়; কেন client price পাঠায় না; Stripe hosted Checkout; success page vs webhook payment proof; TanStack Query polling দিয়ে asynchronous status দেখা।
- Video 2: `useCreateCheckout` mutation, stable idempotency key, Checkout URL redirect, `useBookingPaymentStatus` query/polling, terminal status-এ polling বন্ধ, booking/ticket cache invalidation; common mistakes (success URL-তে paid ধরে নেওয়া, polling অনন্ত চালানো, double-click, mutation blind retry)।

ভিডিওতে কেবল নিজের implemented এবং test-passed code দেখাতে হবে। Server webhook logic frontend-এ implement করার দাবি করা যাবে না; backend verification কীভাবে frontend status-এ প্রতিফলিত হয় সেটা explain করতে হবে।

---

## 20. Final Hiring Requirement Acceptance Checklist

### Roles & Dashboard

- [ ] `ATTENDEE`, `ORGANIZER`, `ADMIN` roles consistent।
- [ ] Login-এর পরে role-specific dashboard landing।
- [ ] প্রত্যেক role-এর menu ও data আলাদা।
- [ ] Dashboard stats backend real DB response থেকে; mock stats নয়।
- [ ] Admin all users দেখতে, role change করতে, block/unblock করতে পারে।

### Authentication & JWT

- [ ] Email/password register/login।
- [ ] Google login; server ID token verify করে।
- [ ] Private API request-এ access JWT header।
- [ ] Refresh token HttpOnly cookie; access token memory-only।
- [ ] Client private route guard + intended `returnTo` redirect।
- [ ] Wrong role route access blocked; backend API security authoritative।
- [ ] Reload private route session restore করে।
- [ ] কোনো JWT/refresh secret localStorage বা source code-এ নেই।

### CRUD & Data Access

- [ ] Organizer Event full create/read/update/delete/publish/cancel UI।
- [ ] Organizer TicketType full create/read/update/delete/deactivate UI।
- [ ] User শুধু নিজের/নিজের event resource edit/delete করতে পারে; server ownership enforce করে।
- [ ] Main event list server-side search/filter/sort/pagination।
- [ ] Admin users listing server-side search/filter/sort/pagination।
- [ ] Client forms Zod validation + backend Zod errors handle করে।

### Booking & Stripe

- [ ] Public event browse/details।
- [ ] Ticket quantity select and checkout start।
- [ ] Checkout body has no client-trusted price/total/buyer ID।
- [ ] Stripe Test Mode hosted checkout redirect।
- [ ] Client payment success শুধুমাত্র backend verified status-এর পরে দেখায়।
- [ ] Pending/failed/expired/cancelled/payment-review state handle।
- [ ] User নিজের booking/payment history দেখতে পারে।
- [ ] Admin সব payments দেখতে পারে।
- [ ] Double submit/409 sold out gracefully handled।

### UI, Deployment & Code

- [ ] Mobile/tablet/desktop responsive।
- [ ] Loading, empty, error, retry, pending mutation states।
- [ ] Public Next.js pages server-rendered where appropriate।
- [ ] TanStack Query used for API server state; query keys/invalidation consistent।
- [ ] Next.js App Router; React Router absent।
- [ ] Live client + live server integrated।
- [ ] Private route reload works after deployment।
- [ ] Client/server public GitHub repositories এবং meaningful commit history।
- [ ] README roles/features/stack/live links/admin credentials/token storage/design decision covers।
- [ ] Attendee/Organizer/Admin demo credentials work।
- [ ] Theory video + hands-on video (8–12 min each) ready with Bangla teaching।

---

## 21. Scope Control — Mandatory vs Optional

### Hiring-task mandatory — First priority

- Next.js App Router setup।
- TanStack Query API state handling।
- Auth (email/password + Google), JWT refresh, protected route, role guards।
- Three role dashboards and role-specific navigation/data।
- Admin users list/role update/block।
- Event CRUD এবং TicketType CRUD UI; ownership error handling।
- Event server-side search/filter/sort/pagination।
- Browse/details/ticket selection/checkout flow।
- Stripe Test Mode redirect + webhook-driven status handling UI।
- Booking/payment history; Admin payments overview।
- Responsive UI, loading/empty/error states, live deploy/reload।
- Tests, README, test credentials, meaningful commits।

### Server Plan-এর সঙ্গে synchronized domain features

- Issued tickets display ও QR if the backend issues `IssuedTicket` records।
- Organizer manual check-in UI if `/events/:eventId/check-in` is implemented।
- Booking/payment review, refund status display if backend returns those states।

### Bonus — Mandatory green হওয়ার পরে

- Camera-based QR scanner; manual code entry আগে complete হতে হবে।
- Real-time updates/Socket.IO।
- Image upload UI if server Cloudinary/S3 upload endpoint exists।
- Advanced chart/export/download receipts।
- Theme switcher / advanced animations।
- Multi-language UI।

Bonus feature mandatory auth/payment/CRUD/testing/deployment অসম্পূর্ণ রেখে শুরু করা যাবে না।

---

## 22. External Documentation / Technical References

Implementation-এর সময় current official documentation অনুসরণ করবে:

- Next.js App Router: https://nextjs.org/docs/app
- Next.js Project Structure: https://nextjs.org/docs/app/getting-started/project-structure
- Next.js Server and Client Components: https://nextjs.org/docs/app/getting-started/server-and-client-components
- Next.js Fetching Data: https://nextjs.org/docs/app/getting-started/fetching-data
- Next.js Environment Variables: https://nextjs.org/docs/app/guides/environment-variables
- TanStack Query Advanced SSR / Next.js App Router: https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr
- TanStack Query Server Rendering & Hydration: https://tanstack.com/query/latest/docs/framework/react/guides/ssr
- TanStack Query Mutations: https://tanstack.com/query/latest/docs/framework/react/guides/mutations
- Axios: https://axios-http.com/docs/intro
- Zustand: https://zustand.docs.pmnd.rs/getting-started/introduction
- React Hook Form: https://react-hook-form.com/get-started
- Zod: https://zod.dev/
- Google Identity Services: https://developers.google.com/identity/gsi/web/guides/overview
- Google ID Token server verification: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- Stripe Checkout (hosted page): https://docs.stripe.com/payments/checkout
- Stripe Checkout fulfillment/webhook: https://docs.stripe.com/checkout/fulfillment

---

## 23. Final Implementation Rule

এই plan implement করার সময় প্রতিটি phase-এর আগে companion Server Plan এবং actual API code/contract review করতে হবে। Server API ready না হলে client-এ fake endpoint, fake payment result বা fake dashboard stats তৈরি করা যাবে না।

প্রতিটি phase-এ:

1. Relevant server endpoint/DTO/role/enum inspect করবে।
2. Client-এর exact NEW/UPDATE file list এবং implementation plan তৈরি করবে।
3. Reference architecture অনুযায়ী small focused changes করবে; unnecessary rewrite নয়।
4. API methods, query hooks, query keys, invalidation আলাদা রাখবে।
5. Typecheck, lint, unit/component/integration tests run করবে।
6. Auth, role, ownership, payment state, error/empty/loading/retry ও responsive cases review করবে।
7. Acceptance checklist pass হলে meaningful commit করবে; তারপর next phase।

**Definition of Done:** শুধু UI render হলেই feature complete নয়। API contract, server authorization, user ownership, query-cache correctness, retry/idempotency, webhook-driven payment status, reload/session restore, responsive accessibility, error states, tests এবং README/deployment readiness verify না করা পর্যন্ত phase complete ঘোষণা করা যাবে না।
