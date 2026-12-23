import { BookingStatus } from '@prisma/client';
import { z } from 'zod';

export const adminBookingListQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(120).optional(),
    status: z.nativeEnum(BookingStatus).optional(),
    currency: z.string().trim().toLowerCase().regex(/^[a-z]{3}$/).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'totalAmount', 'status']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export type AdminBookingListQuery = z.infer<typeof adminBookingListQuerySchema>;
