import type { UserRole, UserStatus } from '@prisma/client';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokenResponse {
  accessToken: string;
}

export interface LogoutResponse {
  loggedOut: true;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface GoogleLoginInput {
  idToken: string;
}

export interface AuthSessionResult {
  accessToken: string;
  refreshTokenRaw: string;
  refreshCookieMaxAgeMs: number;
}
