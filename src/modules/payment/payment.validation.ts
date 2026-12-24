import { z } from 'zod';

export const paymentListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export const checkoutReturnQuerySchema = z
  .object({
    bookingId: z.string().uuid(),
    sessionId: z
      .string()
      .min(10)
      .max(255)
      .regex(/^cs_(test|live)_[A-Za-z0-9]+$/),
  })
  .strict();

export type PaymentListQueryParams = z.infer<typeof paymentListQuerySchema>;

export type CheckoutReturnQueryParams = z.infer<typeof checkoutReturnQuerySchema>;
