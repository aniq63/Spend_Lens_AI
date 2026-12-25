export interface AuthUser {
  id: string;
  email: string;
  full_name: string | null;
  email_confirmed_at?: string | null;
  created_at?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthSessionPayload {
  access_token?: string | null;
  refresh_token?: string | null;
  token_type?: string;
  expires_in?: number | null;
}

export interface SignupRequest {
  full_name: string;
  email: string;
  password: string;
}

export interface SignupResponse {
  message: string;
  user: AuthUser;
  session: AuthSessionPayload | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number | null;
  user: AuthUser;
}

export interface RefreshResponse {
  message: string;
  access_token: string | null;
  refresh_token: string | null;
  token_type?: string;
  expires_in?: number | null;
}

export interface LogoutResponse {
  message: string;
}

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUser | null;
}
