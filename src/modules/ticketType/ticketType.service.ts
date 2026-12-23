import { ApiError } from '../../utils/ApiError.js';
import { isPrismaError } from '../../utils/prisma.util.js';
import type { CreateTicketTypeInput, UpdateTicketTypeInput } from './ticketType.interface.js';
import { ticketTypeRepository } from './ticketType.repository.js';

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
  async listPublicByEvent(eventId: string) {
    const result = await ticketTypeRepository.listPublicByEvent(eventId);
    if (!result) throw ApiError.notFound('Published event not found');
    return result;
  }

  async listOrganizerByEvent(eventId: string, organizerId: string) {
    const result = await ticketTypeRepository.listOrganizerByEvent(eventId, organizerId);
    if (!result) throw ApiError.notFound('Event not found');
    return result;
  }

  async create(
    eventId: string,
    organizerId: string,
    input: Omit<CreateTicketTypeInput, 'salesStartAt' | 'salesEndAt'> & {
      salesStartAt?: string;
      salesEndAt?: string;
    },
  ) {
    const salesStartAt = input.salesStartAt ? new Date(input.salesStartAt) : undefined;
    const salesEndAt = input.salesEndAt ? new Date(input.salesEndAt) : undefined;
    validateSalesWindow(salesStartAt, salesEndAt);

    try {
      const createInput: CreateTicketTypeInput = {
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        priceAmount: input.priceAmount,
        currency: input.currency,
        totalQuantity: input.totalQuantity,
        ...(salesStartAt !== undefined ? { salesStartAt } : {}),
        ...(salesEndAt !== undefined ? { salesEndAt } : {}),
      };
      const result = await ticketTypeRepository.create(eventId, organizerId, createInput);
      if (!result) throw ApiError.notFound('Event not found');
      if (result.kind === 'INVALID_SALES_WINDOW') {
        throw ApiError.domain('Ticket sales window must end no later than the event start');
      }
      if (result.kind === 'CURRENCY_MISMATCH') {
        throw ApiError.conflict('All ticket types for an event must use the same currency');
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

  async update(
    ticketTypeId: string,
    organizerId: string,
    input: Omit<UpdateTicketTypeInput, 'salesStartAt' | 'salesEndAt'> & {
      salesStartAt?: string | null;
      salesEndAt?: string | null;
    },
  ) {
    const salesStartAt =
      input.salesStartAt === undefined
        ? undefined
        : input.salesStartAt === null
          ? null
          : new Date(input.salesStartAt);
    const salesEndAt =
      input.salesEndAt === undefined
        ? undefined
        : input.salesEndAt === null
          ? null
          : new Date(input.salesEndAt);
    validateSalesWindow(salesStartAt, salesEndAt);

    try {
      const updateInput: UpdateTicketTypeInput = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceAmount !== undefined ? { priceAmount: input.priceAmount } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.totalQuantity !== undefined ? { totalQuantity: input.totalQuantity } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(salesStartAt !== undefined ? { salesStartAt } : {}),
        ...(salesEndAt !== undefined ? { salesEndAt } : {}),
      };
      const result = await ticketTypeRepository.update(ticketTypeId, organizerId, updateInput);

      if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Ticket type not found');
      if (result.kind === 'INVALID_EVENT_STATE') {
        throw ApiError.conflict('Ticket types cannot be changed for cancelled or completed events');
      }
      if (result.kind === 'QUANTITY_BELOW_COMMITTED') {
        throw ApiError.conflict('Total quantity cannot be lower than reserved plus sold tickets');
      }
      if (result.kind === 'INVALID_SALES_WINDOW') {
        throw ApiError.domain('Ticket sales window must end no later than the event start');
      }
      if (result.kind === 'CURRENCY_MISMATCH') {
        throw ApiError.conflict('All ticket types for an event must use the same currency');
      }
      if (result.kind === 'UPDATED') return result.ticketType;
      throw ApiError.conflict('Ticket type update could not be completed');
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.conflict('Ticket type changed concurrently. Please retry');
      }
      throw error;
    }
  }

  async delete(ticketTypeId: string, organizerId: string) {
    try {
      const result = await ticketTypeRepository.delete(ticketTypeId, organizerId);
      if (result.kind === 'NOT_FOUND') throw ApiError.notFound('Ticket type not found');
      if (result.kind === 'DELETED') return { deleted: true, deactivated: false };
      return { deleted: false, deactivated: true, ticketType: result.ticketType };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (isPrismaError(error, 'P2034')) {
        throw ApiError.conflict('Ticket type changed concurrently. Please retry');
      }
      throw error;
    }
  }
}

export const ticketTypeService = new TicketTypeService();
