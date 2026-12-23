import { describe, expect, it } from 'vitest';
import {
  createEventBodySchema,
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
