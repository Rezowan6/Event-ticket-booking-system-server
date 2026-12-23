import type { RequestHandler } from 'express';
import { prisma } from '../database/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../utils/jwt.util.js';
import type { AuthUser } from '../types/auth.js';

/**
 * Verifies Bearer access JWT, loads user from DB, rejects blocked/missing users.
 * Attaches AuthUser to req.user. Role/status are always from the database.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw ApiError.unauthorized('Authentication required');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw ApiError.unauthorized('Authentication required');
    }

    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw ApiError.unauthorized('User not found');
    }

    if (user.status === 'BLOCKED') {
      throw ApiError.unauthorized('Account is blocked');
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
    };

    req.user = authUser;
    next();
  } catch (err) {
    next(err);
  }
};
