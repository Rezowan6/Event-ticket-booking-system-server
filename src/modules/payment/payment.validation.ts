import { z } from 'zod';

export const paymentListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export type PaymentListQueryParams = z.infer<typeof paymentListQuerySchema>;
