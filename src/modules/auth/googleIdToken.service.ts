import { OAuth2Client } from 'google-auth-library';
import { env } from '../../configs/env.js';
import { ApiError } from '../../utils/ApiError.js';

export interface GoogleIdentity {
  providerAccountId: string;
  email: string;
  name: string;
  emailIsAuthoritative: boolean;
}

type GoogleAuthClient = Pick<OAuth2Client, 'verifyIdToken'>;

export class GoogleIdTokenService {
  constructor(
    private readonly client: GoogleAuthClient = new OAuth2Client(),
    private readonly clientId: string = env.GOOGLE_CLIENT_ID,
  ) {}

  async verify(idToken: string): Promise<GoogleIdentity> {
    const audience = this.clientId.trim();

    if (!audience) {
      throw ApiError.serviceUnavailable('Google login is not configured');
    }

    try {
      // Google library verifies signature, expiration and audience.
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience,
      });

      const payload = ticket.getPayload();

      if (!payload) {
        throw ApiError.unauthorized('Invalid Google ID token');
      }

      const email = payload.email?.trim().toLowerCase();

      if (
        !payload.sub ||
        payload.sub.length > 255 ||
        !email ||
        email.length > 255 ||
        !email.includes('@') ||
        payload.email_verified !== true
      ) {
        throw ApiError.unauthorized('A verified Google email is required');
      }

      const validIssuer =
        payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com';

      if (!validIssuer) {
        throw ApiError.unauthorized('Invalid Google token issuer');
      }

      const fallbackName = email.split('@')[0] || 'Google User';

      const name = (payload.name?.trim() || fallbackName).slice(0, 120);

      return {
        providerAccountId: payload.sub,
        email,
        name,
        emailIsAuthoritative: email.endsWith('@gmail.com') || Boolean(payload.hd?.trim()),
      };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      // Do not expose Google's internal verification errors.
      throw ApiError.unauthorized('Invalid or expired Google ID token');
    }
  }
}

export const googleIdTokenService = new GoogleIdTokenService();
