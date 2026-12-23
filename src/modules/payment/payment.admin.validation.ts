import { PaymentStatus } from '@prisma/client';
import { z } from 'zod';

export const adminPaymentListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    status: z.nativeEnum(PaymentStatus).optional(),
    currency: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{3}$/)
      .optional(),
    search: z.string().trim().min(1).max(120).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export const adminBookingIdParamsSchema = z.object({ bookingId: z.string().uuid() }).strict();

export const adminRefundBodySchema = z
  .object({
    reason: z.string().trim().min(10).max(500),
  })
  .strict();

export type AdminPaymentListQuery = z.infer<typeof adminPaymentListQuerySchema>;
export type AdminBookingIdParams = z.infer<typeof adminBookingIdParamsSchema>;
export type AdminRefundBody = z.infer<typeof adminRefundBodySchema>;
