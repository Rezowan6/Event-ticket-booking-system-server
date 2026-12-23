import { z } from 'zod';

/** Canonical UUID route parameter schema shared by event-scoped modules. */
export const eventIdParamsSchema = z.object({ eventId: z.string().uuid() }).strict();
