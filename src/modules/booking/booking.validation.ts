import { BookingStatus, PaymentStatus } from '@prisma/client';
import { z } from 'zod';
import { eventIdParamsSchema } from '../../utils/validation.util.js';

const bookingItemSchema = z
  .object({
    ticketTypeId: z.string().uuid('Invalid ticket type ID'),
    quantity: z.number().int().min(1).max(2_147_483_647),
  })
  .strict();

export const createBookingBodySchema = z
  .object({
    items: z.array(bookingItemSchema).min(1).max(10),
  })
  .strict()
  .superRefine((value, ctx) => {
    const ids = value.items.map((item) => item.ticketTypeId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Each ticket type can appear only once',
      });
    }
  });

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency-Key must contain at least 8 characters')
  .max(128, 'Idempotency-Key must not exceed 128 characters')
  .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency-Key contains unsupported characters');

export const bookingIdParamsSchema = z
  .object({
    bookingId: z.string().uuid('Invalid booking ID'),
  })
  .strict();

const bookingManagementListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    status: z.nativeEnum(BookingStatus).optional(),
    paymentStatus: z.nativeEnum(PaymentStatus).optional(),
    currency: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{3}$/)
      .optional(),
    search: z.string().trim().min(1).max(120).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'totalAmount', 'bookingCode']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export const adminBookingListQuerySchema = bookingManagementListQuerySchema;
export const organizerEventBookingListQuerySchema = bookingManagementListQuerySchema;
export const organizerEventIdParamsSchema = eventIdParamsSchema;

export const bookingListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export type CreateBookingBody = z.infer<typeof createBookingBodySchema>;
export type BookingIdParams = z.infer<typeof bookingIdParamsSchema>;
export type BookingListQueryParams = z.infer<typeof bookingListQuerySchema>;
export type BookingManagementListQueryParams = z.infer<typeof bookingManagementListQuerySchema>;
export type OrganizerEventIdParams = z.infer<typeof organizerEventIdParamsSchema>;
