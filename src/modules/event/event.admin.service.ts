import { eventAdminRepository } from './event.admin.repository.js';
import type { AdminEventListQuery } from './event.admin.validation.js';

export class EventAdminService {
  listEvents(query: AdminEventListQuery) {
    return eventAdminRepository.listEvents(query);
  }
}

export const eventAdminService = new EventAdminService();
