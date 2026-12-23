import { z } from 'zod';

export const registerBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120, 'Name must be at most 120 characters'),
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export const loginBodySchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

export const googleLoginBodySchema = z.object({
  idToken: z
    .string()
    .trim()
    .min(1, 'Google ID token is required')
    .max(16_384, 'Google ID token is too large'),
});

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type GoogleLoginBody = z.infer<typeof googleLoginBodySchema>;
