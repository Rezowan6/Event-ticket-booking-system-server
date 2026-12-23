import { beforeEach, describe, expect, it, vi } from 'vitest';

const repositoryMocks = vi.hoisted(() => ({
  listPublicByEvent: vi.fn(),
  listOrganizerByEvent: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../src/modules/ticketType/ticketType.repository.js', () => ({
  ticketTypeRepository: repositoryMocks,
}));

import { ticketTypeService } from '../src/modules/ticketType/ticketType.service.js';

describe('TicketTypeService - Phase 8', () => {
  beforeEach(() => vi.resetAllMocks());

  it('returns public ticket types from repository', async () => {
    repositoryMocks.listPublicByEvent.mockResolvedValue([]);
    await expect(ticketTypeService.listPublicByEvent('event-id')).resolves.toEqual([]);
  });

  it('returns 404 for organizer access to another event', async () => {
    repositoryMocks.listOrganizerByEvent.mockResolvedValue(null);
    await expect(
      ticketTypeService.listOrganizerByEvent('event-id', 'organizer-id'),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('rejects invalid sales window before database write', async () => {
    await expect(
      ticketTypeService.create('event-id', 'organizer-id', {
        name: 'General',
        priceAmount: 1000,
        currency: 'usd',
        totalQuantity: 10,
        salesStartAt: '2027-01-10T10:00:00Z',
        salesEndAt: '2027-01-10T09:00:00Z',
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
    expect(repositoryMocks.create).not.toHaveBeenCalled();
  });

  it('returns 404 when public ticket tiers belong to an unpublished or missing event', async () => {
    repositoryMocks.listPublicByEvent.mockResolvedValue(null);
    await expect(ticketTypeService.listPublicByEvent('event-id')).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  });

  it('rejects event currency mismatch', async () => {
    repositoryMocks.create.mockResolvedValue({ kind: 'CURRENCY_MISMATCH' });
    await expect(
      ticketTypeService.create('event-id', 'organizer-id', {
        name: 'VIP',
        priceAmount: 5000,
        currency: 'eur',
        totalQuantity: 10,
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('rejects reducing capacity below reserved plus sold inventory', async () => {
    repositoryMocks.update.mockResolvedValue({ kind: 'QUANTITY_BELOW_COMMITTED' });
    await expect(
      ticketTypeService.update('ticket-id', 'organizer-id', { totalQuantity: 4 }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('deactivates ticket type when history exists', async () => {
    repositoryMocks.delete.mockResolvedValue({
      kind: 'DEACTIVATED',
      ticketType: { id: 'ticket-id' },
    });
    await expect(ticketTypeService.delete('ticket-id', 'organizer-id')).resolves.toEqual({
      deleted: false,
      deactivated: true,
      ticketType: { id: 'ticket-id' },
    });
  });
});
