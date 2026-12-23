import { z } from 'zod';
import { EVENT_CATEGORIES } from './event.interface.js';

const categorySchema = z.string().trim().toLowerCase().pipe(z.enum(EVENT_CATEGORIES));

const dateTimeSchema = z.string().datetime({
  offset: true,
});

const imageUrlSchema = z
  .string()
  .url('Invalid image URL')
  .max(500)
  .refine((value) => value.startsWith('https://'), {
    message: 'Image URL must use HTTPS',
  });

export const createEventBodySchema = z
  .object({
    title: z.string().trim().min(3).max(200),

    category: categorySchema,

    description: z.string().trim().min(10).max(20_000),

    venue: z.string().trim().min(2).max(200),

    city: z.string().trim().min(2).max(100),

    startsAt: dateTimeSchema,

    endsAt: dateTimeSchema,

    timezone: z.string().trim().min(1).max(64),

    imageUrl: imageUrlSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (new Date(data.endsAt).getTime() <= new Date(data.startsAt).getTime()) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Event end time must be after start time',
      });
    }
  });

export const updateEventBodySchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),

    category: categorySchema.optional(),

    description: z.string().trim().min(10).max(20_000).optional(),

    venue: z.string().trim().min(2).max(200).optional(),

    city: z.string().trim().min(2).max(100).optional(),

    startsAt: dateTimeSchema.optional(),

    endsAt: dateTimeSchema.optional(),

    timezone: z.string().trim().min(1).max(64).optional(),

    imageUrl: imageUrlSchema.nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const eventIdParamsSchema = z
  .object({
    eventId: z.string().uuid('Invalid event ID'),
  })
  .strict();

export const organizerEventListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    pageSize: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict();

export type CreateEventBody = z.infer<typeof createEventBodySchema>;
export type UpdateEventBody = z.infer<typeof updateEventBodySchema>;
export type EventIdParams = z.infer<typeof eventIdParamsSchema>;
export type OrganizerEventListQueryParams = z.infer<typeof organizerEventListQuerySchema>;
