import { describe, expect, it } from 'vitest';
import {
  createEventBodySchema,
  publicEventListQuerySchema,
  updateEventBodySchema,
} from '../src/modules/event/event.validation.js';

describe('Event validation - Phase 7', () => {
  const validEvent = {
    title: 'Dhaka Tech Conference',
    category: 'conference',
    description: 'A technology conference in Dhaka.',
    venue: 'International Convention City',
    city: 'Dhaka',
    startsAt: '2027-01-10T10:00:00+06:00',
    endsAt: '2027-01-10T17:00:00+06:00',
    timezone: 'Asia/Dhaka',
  };

  it('accepts valid event data', () => {
    expect(createEventBodySchema.safeParse(validEvent).success).toBe(true);
  });

  it('normalizes event category', () => {
    const result = createEventBodySchema.safeParse({
      ...validEvent,
      category: ' CONFERENCE ',
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.category).toBe('conference');
    }
  });

  it('rejects unsupported event category', () => {
    const result = createEventBodySchema.safeParse({
      ...validEvent,
      category: 'unsupported',
    });

    expect(result.success).toBe(false);
  });

  it('rejects end time before start time', () => {
    const result = createEventBodySchema.safeParse({
      ...validEvent,
      endsAt: '2027-01-10T09:00:00+06:00',
    });

    expect(result.success).toBe(false);
  });

  it('rejects unknown client-controlled fields', () => {
    const result = createEventBodySchema.safeParse({
      ...validEvent,
      organizerId: 'attacker-id',
      status: 'PUBLISHED',
      slug: 'custom-slug',
    });

    expect(result.success).toBe(false);
  });

  it('rejects empty event update', () => {
    expect(updateEventBodySchema.safeParse({}).success).toBe(false);
  });

  it('accepts partial event update', () => {
    expect(
      updateEventBodySchema.safeParse({
        title: 'Updated Event Title',
      }).success,
    ).toBe(true);
  });

  it('rejects non-HTTPS image URL', () => {
    const result = createEventBodySchema.safeParse({
      ...validEvent,
      imageUrl: 'http://example.com/event.jpg',
    });

    expect(result.success).toBe(false);
  });
});

describe('Public event list query validation - Phase 9', () => {
  it('applies safe defaults for public event discovery', () => {
    const parsed = publicEventListQuerySchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toMatchObject({
        availableOnly: false,
        sortBy: 'startsAt',
        sortOrder: 'asc',
        page: 1,
        pageSize: 12,
      });
    }
  });

  it('normalizes category and accepts supported filters', () => {
    const parsed = publicEventListQuerySchema.safeParse({
      search: '  tech  ',
      city: 'Dhaka',
      category: ' CONFERENCE ',
      from: '2027-01-01T00:00:00+06:00',
      to: '2027-01-31T23:59:59+06:00',
      availableOnly: 'true',
      sortBy: 'title',
      sortOrder: 'desc',
      page: '2',
      pageSize: '20',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toMatchObject({
        search: 'tech',
        category: 'conference',
        availableOnly: true,
        sortBy: 'title',
        sortOrder: 'desc',
        page: 2,
        pageSize: 20,
      });
    }
  });

  it('rejects unsupported category, sort field and sort order', () => {
    expect(publicEventListQuerySchema.safeParse({ category: 'unknown' }).success).toBe(false);
    expect(publicEventListQuerySchema.safeParse({ sortBy: 'organizerId' }).success).toBe(false);
    expect(publicEventListQuerySchema.safeParse({ sortOrder: 'random' }).success).toBe(false);
  });

  it('rejects invalid dates and reversed date ranges', () => {
    expect(publicEventListQuerySchema.safeParse({ from: 'not-a-date' }).success).toBe(false);
    expect(
      publicEventListQuerySchema.safeParse({
        from: '2027-02-01T00:00:00Z',
        to: '2027-01-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('rejects excessive pagination and unknown query fields', () => {
    expect(publicEventListQuerySchema.safeParse({ pageSize: '51' }).success).toBe(false);
    expect(publicEventListQuerySchema.safeParse({ sort: 'price' }).success).toBe(false);
  });

  it('does not coerce the string false into true for availableOnly', () => {
    const parsed = publicEventListQuerySchema.safeParse({ availableOnly: 'false' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.availableOnly).toBe(false);
  });
});
