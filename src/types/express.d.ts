import 'express';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      // Populated by authenticate middleware in Phase 3+
      user?: {
        id: string;
        email: string;
        role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';
        status: 'ACTIVE' | 'BLOCKED';
      };
    }
  }
}

export {};
