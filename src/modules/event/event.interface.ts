import type { EventStatus } from '@prisma/client';

export const EVENT_CATEGORIES = [
  'concert',
  'conference',
  'sports',
  'festival',
  'theater',
  'workshop',
  'exhibition',
  'meetup',
  'other',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export interface CreateEventInput {
  title: string;
  category: EventCategory;
  description: string;
  venue: string;
  city: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  imageUrl?: string;
}

export interface UpdateEventInput {
  title?: string;
  category?: EventCategory;
  description?: string;
  venue?: string;
  city?: string;
  startsAt?: Date;
  endsAt?: Date;
  timezone?: string;
  imageUrl?: string | null;
}

export interface OrganizerEventListQuery {
  page: number;
  pageSize: number;
}

export interface AdminEventListQuery {
  search?: string;
  status?: EventStatus;
  category?: EventCategory;
  organizerId?: string;
  from?: string;
  to?: string;
  sortBy: 'createdAt' | 'updatedAt' | 'startsAt' | 'title' | 'status';
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

export type PublicEventSortField = 'startsAt' | 'createdAt' | 'title';
export type SortOrder = 'asc' | 'desc';

export interface PublicEventListQuery {
  search?: string;
  city?: string;
  category?: EventCategory;
  from?: string;
  to?: string;
  availableOnly: boolean;
  sortBy: PublicEventSortField;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

export interface EventMutationContext {
  organizerId: string;
}

export type EventMutationResult =
  | { kind: 'NOT_FOUND' }
  | { kind: 'INVALID_STATE'; status: EventStatus }
  | { kind: 'HAS_HISTORY' }
  | { kind: 'HAS_ACTIVE_BOOKINGS' }
  | { kind: 'UPDATED'; event: unknown };
