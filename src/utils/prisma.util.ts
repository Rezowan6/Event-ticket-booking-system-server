import { Prisma } from '@prisma/client';

/** Type-safe check for a known Prisma request error code. */
export function isPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}
