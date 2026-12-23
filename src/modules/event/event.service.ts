import { randomUUID } from 'node:crypto';
import { ApiError } from '../../utils/ApiError.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import { eventRepository } from './event.repository.js';
import type {
  AdminEventListQuery,
  CreateEventInput,
  OrganizerEventListQuery,
  PublicEventListQuery,
  UpdateEventInput,
} from './event.interface.js';

function createSlug(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 190);

  return `${base || 'event'}-${randomUUID().slice(0, 8)}`;
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}

function validateEventDates(startsAt: Date, endsAt: Date): void {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw ApiError.validation('Invalid event date');
  }
  if (startsAt <= new Date()) {
    throw ApiError.domain('Event start time must be in the future');
  }
  if (endsAt <= startsAt) {
    throw ApiError.domain('Event end time must be after start time');
  }
}

export class EventService {
  async createEvent(
    organizerId: string,
    input: Omit<CreateEventInput, 'startsAt' | 'endsAt'> & {
      startsAt: string;
      endsAt: string;
    },
  ) {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    validateEventDates(startsAt, endsAt);

    if (!isValidTimezone(input.timezone)) {
      throw ApiError.validation('Invalid IANA timezone');
    }

    try {
      return await eventRepository.create({
        ...input,
        startsAt,
        endsAt,
        organizerId,
        slug: createSlug(input.title),
      });
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw ApiError.conflict('Event slug already exists');
      }
      throw error;
    }
  }

  async getPublicEvent(eventId: string) {
    const event = await eventRepository.findPublicById(eventId);
    if (!event) throw ApiError.notFound('Published event not found');
    return event;
  }

  async getOrganizerEvent(eventId: string, organizerId: string) {
    const event = await eventRepository.findOrganizerById(eventId, organizerId);
    if (!event) throw ApiError.notFound('Event not found');
    return event;
  }

  listOrganizerEvents(organizerId: string, query: OrganizerEventListQuery) {
    return eventRepository.listOrganizerEvents(organizerId, query);
  }

  listPublicEvents(query: PublicEventListQuery) {
    return eventRepository.listPublicEvents(query);
  }

  listAdminEvents(query: AdminEventListQuery) {
    return eventRepository.listAdminEvents(query);
  }

  async updateEvent(
    eventId: string,
    organizerId: string,
    input: Omit<UpdateEventInput, 'startsAt' | 'endsAt'> & {
      startsAt?: string;
      endsAt?: string;
    },
  ) {
    const existing = await eventRepository.findOrganizerById(eventId, organizerId);
    if (!existing) throw ApiError.notFound('Event not found');
    if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
      throw ApiError.conflict(`A ${existing.status.toLowerCase()} event cannot be updated`);
    }

    const startsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : existing.endsAt;
    validateEventDates(startsAt, endsAt);

    const timezone = input.timezone ?? existing.timezone;
    if (!isValidTimezone(timezone)) throw ApiError.validation('Invalid IANA timezone');

    const updateData: UpdateEventInput = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.venue !== undefined ? { venue: input.venue } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.startsAt !== undefined ? { startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
    };

    try {
      return await eventRepository.update(eventId, organizerId, updateData);
    } catch (error) {
      if (isPrismaError(error, 'P2025')) throw ApiError.notFound('Event not found');
      if (isPrismaError(error, 'P2002')) throw ApiError.conflict('Event slug already exists');
      throw error;
    }
  }

  async publishEvent(eventId: string, organizerId: string) {
    const result = await eventRepository.publish(eventId, organizerId);
    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Event not found');
    if (result.kind === 'INVALID_STATE') {
      throw ApiError.conflict('Only a future draft event can be published');
    }
    if (
      result.kind === 'HAS_HISTORY' ||
      result.kind === 'HAS_ACTIVE_BOOKINGS' ||
      result.kind === 'DELETED'
    ) {
      throw ApiError.conflict('Unexpected event state while publishing');
    }
    return result.event;
  }

  async cancelEvent(eventId: string, organizerId: string) {
    const result = await eventRepository.cancel(eventId, organizerId);
    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Event not found');
    if (result.kind === 'INVALID_STATE') {
      throw ApiError.conflict('Completed event cannot be cancelled');
    }
    if (result.kind === 'HAS_ACTIVE_BOOKINGS') {
      throw ApiError.conflict('Event has active bookings. Resolve bookings before cancellation');
    }
    if (result.kind === 'HAS_HISTORY' || result.kind === 'DELETED') {
      throw ApiError.conflict('Unexpected event state while cancelling');
    }
    return result.event;
  }

  async deleteEvent(eventId: string, organizerId: string) {
    const result = await eventRepository.deleteDraft(eventId, organizerId);
    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Event not found');
    if (result.kind === 'INVALID_STATE') {
      throw ApiError.conflict('Only draft events can be permanently deleted');
    }
    if (result.kind === 'HAS_HISTORY') {
      throw ApiError.conflict('Event has historical bookings or tickets and cannot be deleted');
    }
    if (result.kind === 'HAS_ACTIVE_BOOKINGS') {
      throw ApiError.conflict('Event has active bookings or issued tickets and cannot be deleted');
    }
    if (result.kind === 'DELETED') return { deleted: true, eventId };
    throw ApiError.conflict('Unexpected event state while deleting');
  }
}

export const eventService = new EventService();
