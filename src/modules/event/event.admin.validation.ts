import { EventStatus } from '@prisma/client';
import { z } from 'zod';
import { EVENT_CATEGORIES } from './event.interface.js';

export const adminEventListQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(100).optional(),
    status: z.nativeEnum(EventStatus).optional(),
    category: z.enum(EVENT_CATEGORIES).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    sortBy: z.enum(['createdAt', 'startsAt', 'title', 'status']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export type AdminEventListQuery = z.infer<typeof adminEventListQuerySchema>;
