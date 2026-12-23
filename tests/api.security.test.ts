import { once } from 'node:events';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  users: new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';
      status: 'ACTIVE' | 'BLOCKED';
    }
  >(),
  userFindUnique: vi.fn(),
  auth: {
    register: vi.fn(),
    login: vi.fn(),
    googleLogin: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
  },
  user: {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    listUsers: vi.fn(),
    changeUserRole: vi.fn(),
    changeUserStatus: vi.fn(),
  },
  event: {
    listPublicEvents: vi.fn(),
    getPublicEvent: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    publishEvent: vi.fn(),
    cancelEvent: vi.fn(),
    deleteEvent: vi.fn(),
    listAdminEvents: vi.fn(),
  },
  booking: {
    createBooking: vi.fn(),
    listMyBookings: vi.fn(),
    getMyBooking: vi.fn(),
    cancelMyBooking: vi.fn(),
    listAdminBookings: vi.fn(),
    listOrganizerEventBookings: vi.fn(),
  },
}));

vi.mock('../src/database/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
    },
  },
}));
vi.mock('../src/modules/auth/auth.service.js', () => ({
  authService: mocks.auth,
}));
vi.mock('../src/modules/user/user.service.js', () => ({
  userService: mocks.user,
}));
vi.mock('../src/modules/event/event.service.js', () => ({
  eventService: mocks.event,
}));
vi.mock('../src/modules/booking/booking.service.js', () => ({
  bookingService: mocks.booking,
}));

import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/utils/jwt.util.js';

let server: Server | undefined;
let baseUrl: string;

const attendee = {
  id: 'phase16-attendee',
  name: 'Phase 16 Attendee',
  email: 'attendee@phase16.invalid',
  role: 'ATTENDEE' as const,
  status: 'ACTIVE' as const,
};
const organizer = {
  id: 'phase16-organizer',
  name: 'Phase 16 Organizer',
  email: 'organizer@phase16.invalid',
  role: 'ORGANIZER' as const,
  status: 'ACTIVE' as const,
};
const admin = {
  id: 'phase16-admin',
  name: 'Phase 16 Admin',
  email: 'admin@phase16.invalid',
  role: 'ADMIN' as const,
  status: 'ACTIVE' as const,
};
const blockedAttendee = {
  id: 'phase16-blocked',
  name: 'Blocked Attendee',
  email: 'blocked@phase16.invalid',
  role: 'ATTENDEE' as const,
  status: 'BLOCKED' as const,
};

function bearer(userId: string): string {
  return `Bearer ${signAccessToken(userId).token}`;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${baseUrl}${path}`, init);
}

describe('Phase 16 HTTP authorization and validation boundaries', () => {
  beforeAll(async () => {
    mocks.users.set(attendee.id, attendee);
    mocks.users.set(organizer.id, organizer);
    mocks.users.set(admin.id, admin);
    mocks.users.set(blockedAttendee.id, blockedAttendee);
    mocks.userFindUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve(mocks.users.get(where.id) ?? null),
    );

    mocks.auth.register.mockResolvedValue(attendee);
    mocks.auth.login.mockResolvedValue({
      accessToken: 'test-access-token',
      refreshTokenRaw: 'opaque-refresh-token',
      refreshCookieMaxAgeMs: 60_000,
    });
    mocks.auth.googleLogin.mockResolvedValue({
      accessToken: 'test-access-token',
      refreshTokenRaw: 'opaque-refresh-token',
      refreshCookieMaxAgeMs: 60_000,
    });
    mocks.auth.refresh.mockResolvedValue({
      accessToken: 'test-access-token',
      refreshTokenRaw: 'rotated-refresh-token',
      refreshCookieMaxAgeMs: 60_000,
    });
    mocks.auth.logout.mockResolvedValue(undefined);
    mocks.auth.me.mockResolvedValue(attendee);
    mocks.user.getMyProfile.mockResolvedValue(attendee);
    mocks.user.updateMyProfile.mockResolvedValue(attendee);
    mocks.user.listUsers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    mocks.event.listAdminEvents.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    mocks.booking.listAdminBookings.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    mocks.booking.listOrganizerEventBookings.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    mocks.event.cancelEvent.mockResolvedValue({ id: 'event-id', status: 'CANCELLED' });
    mocks.event.listPublicEvents.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 12, totalItems: 0, totalPages: 0 },
    });
    mocks.booking.createBooking.mockResolvedValue({
      booking: { id: 'booking-id' },
      checkoutUrl: 'https://checkout.stripe.com/c/pay/test',
      checkoutExpiresAt: new Date(Date.now() + 60_000),
      replayed: false,
    });

    const activeServer = createApp().listen(0);
    server = activeServer;
    await once(activeServer, 'listening');
    const address = activeServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind to a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    const activeServer = server;
    if (!activeServer) return;
    activeServer.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      activeServer.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('strips a client-supplied ADMIN role during public registration', async () => {
    const response = await request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'New Attendee',
        email: 'new-attendee@phase16.invalid',
        password: 'strong-password-123',
        role: 'ADMIN',
      }),
    });

    expect(response.status).toBe(201);
    expect(mocks.auth.register).toHaveBeenCalledWith({
      name: 'New Attendee',
      email: 'new-attendee@phase16.invalid',
      password: 'strong-password-123',
    });
    expect(mocks.auth.register.mock.calls[0]?.[0]).not.toHaveProperty('role');
  });

  it('denies an attendee access to Admin user management', async () => {
    const response = await request('/api/v1/admin/users', {
      headers: { authorization: bearer(attendee.id) },
    });

    expect(response.status).toBe(403);
    expect(mocks.user.listUsers).not.toHaveBeenCalled();
  });

  it('allows an Admin to access the Admin user list', async () => {
    const response = await request('/api/v1/admin/users', {
      headers: { authorization: bearer(admin.id) },
    });

    expect(response.status).toBe(200);
    expect(mocks.user.listUsers).toHaveBeenCalledOnce();
  });

  it('denies attendee Event creation and Organizer booking creation', async () => {
    const eventResponse = await request('/api/v1/events', {
      method: 'POST',
      headers: {
        authorization: bearer(attendee.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'A Valid Test Event',
        category: 'conference',
        description: 'A valid description for an integration test event',
        venue: 'Test Venue',
        city: 'Dhaka',
        startsAt: '2027-01-10T12:00:00.000Z',
        endsAt: '2027-01-10T14:00:00.000Z',
        timezone: 'Asia/Dhaka',
      }),
    });
    const bookingResponse = await request('/api/v1/bookings/checkout', {
      method: 'POST',
      headers: {
        authorization: bearer(organizer.id),
        'content-type': 'application/json',
        'Idempotency-Key': 'phase16-forbidden-booking',
      },
      body: JSON.stringify({
        items: [{ ticketTypeId: '00000000-0000-4000-8000-000000000001', quantity: 1 }],
      }),
    });

    expect(eventResponse.status).toBe(403);
    expect(bookingResponse.status).toBe(403);
    expect(mocks.event.createEvent).not.toHaveBeenCalled();
    expect(mocks.booking.createBooking).not.toHaveBeenCalled();
  });

  it('rejects invalid sort-field input instead of passing it to Prisma', async () => {
    const response = await request('/api/v1/events?sortBy=constructor');

    expect(response.status).toBe(400);
    expect(mocks.event.listPublicEvents).not.toHaveBeenCalled();
  });

  it('rejects a blocked user using an already-issued access JWT', async () => {
    const response = await request('/api/v1/users/me', {
      headers: { authorization: bearer(blockedAttendee.id) },
    });

    expect(response.status).toBe(401);
    expect(mocks.user.getMyProfile).not.toHaveBeenCalled();
  });

  it('rejects requests from a CORS origin that is not exactly allowlisted', async () => {
    const response = await request('/api/v1/auth/google', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000.attacker.invalid',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ idToken: 'untrusted-token' }),
    });

    expect(response.status).toBe(403);
    expect(mocks.auth.googleLogin).not.toHaveBeenCalled();
  });

  it('applies the authentication rate limit to repeated login attempts', async () => {
    const body = JSON.stringify({
      email: 'attendee@phase16.invalid',
      password: 'strong-password-123',
    });
    const firstTwentyNine = await Promise.all(
      Array.from({ length: 29 }, () =>
        request('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        }),
      ),
    );
    const thirtieth = await request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });

    expect(firstTwentyNine.every((response) => response.status === 200)).toBe(true);
    expect(thirtieth.status).toBe(429);
  });
  it('serves profile DTOs through the documented authenticated endpoints', async () => {
    const getResponse = await request('/api/v1/users/me', {
      headers: { authorization: bearer(attendee.id) },
    });
    const patchResponse = await request('/api/v1/users/me', {
      method: 'PATCH',
      headers: {
        authorization: bearer(attendee.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Updated Attendee' }),
    });

    expect(getResponse.status).toBe(200);
    expect(patchResponse.status).toBe(200);
    expect(mocks.user.getMyProfile).toHaveBeenCalledWith(attendee.id);
    expect(mocks.user.updateMyProfile).toHaveBeenCalledWith(attendee.id, { name: 'Updated Attendee' });
  });

  it('protects Admin event and booking lists with the Admin role', async () => {
    const attendeeEvents = await request('/api/v1/admin/events', {
      headers: { authorization: bearer(attendee.id) },
    });
    const adminEvents = await request('/api/v1/admin/events', {
      headers: { authorization: bearer(admin.id) },
    });
    const adminBookings = await request('/api/v1/admin/bookings', {
      headers: { authorization: bearer(admin.id) },
    });

    expect(attendeeEvents.status).toBe(403);
    expect(adminEvents.status).toBe(200);
    expect(adminBookings.status).toBe(200);
    expect(mocks.event.listAdminEvents).toHaveBeenCalledOnce();
    expect(mocks.booking.listAdminBookings).toHaveBeenCalledOnce();
  });

  it('allows only Organizers to request their event booking list', async () => {
    const eventId = '00000000-0000-4000-8000-000000000123';
    const attendeeResponse = await request(`/api/v1/organizer/events/${eventId}/bookings`, {
      headers: { authorization: bearer(attendee.id) },
    });
    const organizerResponse = await request(`/api/v1/organizer/events/${eventId}/bookings`, {
      headers: { authorization: bearer(organizer.id) },
    });

    expect(attendeeResponse.status).toBe(403);
    expect(organizerResponse.status).toBe(200);
    expect(mocks.booking.listOrganizerEventBookings).toHaveBeenCalledWith(
      eventId,
      organizer.id,
      expect.objectContaining({ page: 1, pageSize: 10 }),
    );
  });

  it('keeps event cancellation Organizer-only as implemented by the server', async () => {
    const eventId = '00000000-0000-4000-8000-000000000123';
    const adminResponse = await request(`/api/v1/events/${eventId}/cancel`, {
      method: 'POST',
      headers: { authorization: bearer(admin.id) },
    });
    const organizerResponse = await request(`/api/v1/events/${eventId}/cancel`, {
      method: 'POST',
      headers: { authorization: bearer(organizer.id) },
    });

    expect(adminResponse.status).toBe(403);
    expect(organizerResponse.status).toBe(200);
    expect(mocks.event.cancelEvent).toHaveBeenCalledWith(eventId, organizer.id);
  });

  it('treats SQL-injection-like search text as a literal validated search value', async () => {
    const search = "' OR 1=1 --";
    const response = await request(`/api/v1/events?search=${encodeURIComponent(search)}`);

    expect(response.status).toBe(200);
    expect(mocks.event.listPublicEvents).toHaveBeenCalledWith(
      expect.objectContaining({ search }),
    );
  });

  it('returns the hosted checkout URL without exposing raw Stripe identifiers', async () => {
    const payment = {
      id: 'payment-id',
      provider: 'stripe',
      status: 'PENDING',
      amount: 2_000,
      currency: 'usd',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mocks.booking.createBooking.mockResolvedValue({
      booking: {
        id: 'booking-id',
        bookingCode: 'AABBCCDDEEFF001122334455',
        status: 'PENDING_PAYMENT',
        totalAmount: 2_000,
        currency: 'usd',
        items: [],
        payments: [payment],
      },
      checkoutUrl: 'https://checkout.stripe.com/c/pay/test',
      checkoutExpiresAt: new Date(Date.now() + 60_000),
      replayed: false,
    });

    const response = await request('/api/v1/bookings/checkout', {
      method: 'POST',
      headers: {
        authorization: bearer(attendee.id),
        'content-type': 'application/json',
        'Idempotency-Key': 'phase16-checkout-contract',
      },
      body: JSON.stringify({
        items: [{ ticketTypeId: '00000000-0000-4000-8000-000000000001', quantity: 1 }],
      }),
    });
    const body = (await response.json()) as { data: Record<string, unknown> };
    const serialized = JSON.stringify(body);

    expect(response.status).toBe(201);
    expect(body.data.checkoutUrl).toBe('https://checkout.stripe.com/c/pay/test');
    expect(body.data.bookingId).toBe('booking-id');
    expect(serialized).not.toContain('checkoutSessionId');
    expect(serialized).not.toContain('stripeCheckoutSessionId');
    expect(serialized).not.toContain('stripePaymentIntentId');
  });

});
