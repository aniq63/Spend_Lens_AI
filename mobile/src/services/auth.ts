import { apiRequest } from '@/services/api';
import type {
  LoginRequest,
  LoginResponse,
  LogoutResponse,
  RefreshResponse,
  SignupRequest,
  SignupResponse,
  AuthUser,
} from '@/types/auth';

const AUTH_PREFIX = '/api/v1/auth';

export const authApi = {
  signup(payload: SignupRequest): Promise<SignupResponse> {
    return apiRequest<SignupResponse>(`${AUTH_PREFIX}/signup`, {
      method: 'POST',
      body: payload,
    });
  },

  login(payload: LoginRequest): Promise<LoginResponse> {
    return apiRequest<LoginResponse>(`${AUTH_PREFIX}/login`, {
      method: 'POST',
      body: payload,
    });
  },

  refresh(refreshToken: string): Promise<RefreshResponse> {
    return apiRequest<RefreshResponse>(`${AUTH_PREFIX}/refresh`, {
      method: 'POST',
      body: { refresh_token: refreshToken },
    });
  },

  me(accessToken: string): Promise<AuthUser> {
    return apiRequest<AuthUser>(`${AUTH_PREFIX}/me`, {
      accessToken,
    });
  },

  logout(accessToken: string): Promise<LogoutResponse> {
    return apiRequest<LogoutResponse>(`${AUTH_PREFIX}/logout`, {
      method: 'POST',
      accessToken,
    });
  },
};
