import { Prisma } from '@prisma/client';
import { ApiError } from '../../utils/ApiError.js';
import type { CreateTicketTypeInput, UpdateTicketTypeInput } from './ticketType.interface.js';
import { ticketTypeRepository } from './ticketType.repository.js';

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function validateSalesWindow(
  salesStartAt: Date | null | undefined,
  salesEndAt: Date | null | undefined,
): void {
  if (salesStartAt && Number.isNaN(salesStartAt.getTime())) {
    throw ApiError.validation('Invalid sales start time');
  }
  if (salesEndAt && Number.isNaN(salesEndAt.getTime())) {
    throw ApiError.validation('Invalid sales end time');
  }
  if (salesStartAt && salesEndAt && salesEndAt <= salesStartAt) {
    throw ApiError.validation('Sales end time must be after sales start time');
  }
}

export class TicketTypeService {
  listPublicByEvent(eventId: string) {
    return ticketTypeRepository.listPublicByEvent(eventId);
  }

  async listOrganizerByEvent(eventId: string, organizerId: string) {
    const result = await ticketTypeRepository.listOrganizerByEvent(eventId, organizerId);
    if (!result) throw ApiError.notFound('Event not found');
    return result;
  }

  async create(eventId: string, organizerId: string, input: Omit<CreateTicketTypeInput, 'salesStartAt' | 'salesEndAt'> & {
    salesStartAt?: string;
    salesEndAt?: string;
  }) {
    const salesStartAt = input.salesStartAt ? new Date(input.salesStartAt) : undefined;
    const salesEndAt = input.salesEndAt ? new Date(input.salesEndAt) : undefined;
    validateSalesWindow(salesStartAt, salesEndAt);

    try {
      const result = await ticketTypeRepository.create(eventId, organizerId, {
        ...input,
        salesStartAt,
        salesEndAt,
      });
      if (!result) throw ApiError.notFound('Event not found');
      if (result.kind === 'INVALID_SALES_WINDOW') {
        throw ApiError.domain('Ticket sales window must fit within the event time range');
      }
      return result.ticketType;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.conflict('Ticket type changed concurrently. Please retry');
      }
      throw error;
    }
  }

  async update(ticketTypeId: string, organizerId: string, input: Omit<UpdateTicketTypeInput, 'salesStartAt' | 'salesEndAt'> & {
    salesStartAt?: string | null;
    salesEndAt?: string | null;
  }) {
    const result = await ticketTypeRepository.update(ticketTypeId, organizerId, {
      ...input,
      ...(input.salesStartAt !== undefined
        ? { salesStartAt: input.salesStartAt === null ? null : new Date(input.salesStartAt) }
        : {}),
      ...(input.salesEndAt !== undefined
        ? { salesEndAt: input.salesEndAt === null ? null : new Date(input.salesEndAt) }
        : {}),
    });

    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Ticket type not found');
    if (result.kind === 'INVALID_EVENT_STATE') {
      throw ApiError.conflict('Ticket types cannot be changed for cancelled or completed events');
    }
    if (result.kind === 'QUANTITY_BELOW_COMMITTED') {
      throw ApiError.conflict('Total quantity cannot be lower than reserved plus sold tickets');
    }
    if (result.kind === 'INVALID_SALES_WINDOW') {
      throw ApiError.domain('Ticket sales window must fit within the event time range');
    }
    if (result.kind === 'UPDATED') return result.ticketType;

    throw ApiError.conflict('Ticket type update could not be completed');
  }

  async delete(ticketTypeId: string, organizerId: string) {
    const result = await ticketTypeRepository.delete(ticketTypeId, organizerId);
    if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Ticket type not found');
    if (result.kind === 'DELETED') return { deleted: true, deactivated: false };
    return { deleted: false, deactivated: true, ticketType: result.ticketType };
  }
}

export const ticketTypeService = new TicketTypeService();
