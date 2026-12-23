import { TicketStatus } from '@prisma/client';
import { z } from 'zod';
import { eventIdParamsSchema } from '../../utils/validation.util.js';
export { eventIdParamsSchema };

export const ticketIdParamsSchema = z.object({ ticketId: z.string().uuid() }).strict();

export const ticketListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    status: z.nativeEnum(TicketStatus).optional(),
  })
  .strict();

export const checkInBodySchema = z
  .object({
    ticketCode: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid ticket code'),
  })
  .strict();

export type TicketListQueryParams = z.infer<typeof ticketListQuerySchema>;
export type CheckInBody = z.infer<typeof checkInBodySchema>;
