import { z } from 'zod';
import { eventIdParamsSchema } from '../../utils/validation.util.js';
export { eventIdParamsSchema };

const moneyAmountSchema = z.number().int().min(0).max(2_147_483_647);
const quantitySchema = z.number().int().min(1).max(2_147_483_647);
const dateTimeSchema = z.string().datetime({ offset: true });

const salesWindowRefinement = (
  value: { salesStartAt?: string | null; salesEndAt?: string | null },
  ctx: z.RefinementCtx,
) => {
  if (value.salesStartAt && value.salesEndAt) {
    if (new Date(value.salesEndAt).getTime() <= new Date(value.salesStartAt).getTime()) {
      ctx.addIssue({
        code: 'custom',
        path: ['salesEndAt'],
        message: 'Sales end time must be after sales start time',
      });
    }
  }
};

export const createTicketTypeBodySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(5_000).optional(),
    priceAmount: moneyAmountSchema,
    currency: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{3}$/, 'Currency must be a 3-letter ISO code'),
    totalQuantity: quantitySchema,
    salesStartAt: dateTimeSchema.optional(),
    salesEndAt: dateTimeSchema.optional(),
  })
  .strict()
  .superRefine(salesWindowRefinement);

export const updateTicketTypeBodySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(5_000).nullable().optional(),
    priceAmount: moneyAmountSchema.optional(),
    currency: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{3}$/, 'Currency must be a 3-letter ISO code')
      .optional(),
    totalQuantity: quantitySchema.optional(),
    salesStartAt: dateTimeSchema.nullable().optional(),
    salesEndAt: dateTimeSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  })
  .superRefine(salesWindowRefinement);

export const ticketTypeIdParamsSchema = z.object({ ticketTypeId: z.string().uuid() }).strict();

export type CreateTicketTypeBody = z.infer<typeof createTicketTypeBodySchema>;
export type UpdateTicketTypeBody = z.infer<typeof updateTicketTypeBodySchema>;
