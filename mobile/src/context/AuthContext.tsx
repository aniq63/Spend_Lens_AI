import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { ApiError, apiRequest, type ApiRequestOptions } from '@/services/api';
import { authApi } from '@/services/auth';
import * as storage from '@/services/storage';
import type { AuthTokens, AuthUser } from '@/types/auth';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface SignUpResult {
  requiresEmailConfirmation: boolean;
  message: string;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  authedRequest: <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function createSessionExpiredError(): ApiError {
  return new ApiError('Your session has expired. Please sign in again.', {
    status: 401,
    kind: 'unauthorized',
  });
}

async function persistSession(tokens: AuthTokens, user: AuthUser): Promise<void> {
  try {
    await storage.saveSession(tokens, user);
  } catch (error) {
    console.warn('Failed to persist the auth session in secure storage.', error);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  const tokensRef = useRef<AuthTokens | null>(null);
  const refreshInFlightRef = useRef<Promise<AuthTokens | null> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearLocalSession = useCallback(async () => {
    tokensRef.current = null;

    if (mountedRef.current) {
      setUser(null);
      setStatus('unauthenticated');
    }

    await storage.clearStoredSession();
  }, []);

  const refreshTokens = useCallback(async (): Promise<AuthTokens | null> => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const run = (async (): Promise<AuthTokens | null> => {
      const refreshToken = tokensRef.current?.refreshToken;

      if (!refreshToken) {
        return null;
      }

      try {
        const response = await authApi.refresh(refreshToken);

        if (!response.access_token || !response.refresh_token) {
          return null;
        }

        const tokens: AuthTokens = {
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
        };

        tokensRef.current = tokens;

        try {
          await storage.saveTokens(tokens);
        } catch (error) {
          console.warn('Failed to persist refreshed tokens.', error);
        }

        return tokens;
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 400 || error.status === 401)
        ) {
          return null;
        }

        throw error;
      }
    })();

    refreshInFlightRef.current = run;

    try {
      return await run;
    } finally {
      if (refreshInFlightRef.current === run) {
        refreshInFlightRef.current = null;
      }
    }
  }, []);

  const authedRequest = useCallback(
    async <T,>(
      path: string,
      options: ApiRequestOptions = {}
    ): Promise<T> => {
      let accessToken = tokensRef.current?.accessToken;

      if (!accessToken) {
        let refreshed: AuthTokens | null;

        try {
          refreshed = await refreshTokens();
        } catch (error) {
          throw error;
        }

        if (!refreshed) {
          await clearLocalSession();
          throw createSessionExpiredError();
        }

        accessToken = refreshed.accessToken;
      }

      try {
        return await apiRequest<T>(path, { ...options, accessToken });
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) {
          throw error;
        }
      }

      let refreshed: AuthTokens | null;

      try {
        refreshed = await refreshTokens();
      } catch (error) {
        throw error;
      }

      if (!refreshed) {
        await clearLocalSession();
        throw createSessionExpiredError();
      }

      try {
        return await apiRequest<T>(path, {
          ...options,
          accessToken: refreshed.accessToken,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearLocalSession();
          throw createSessionExpiredError();
        }

        throw error;
      }
    },
    [clearLocalSession, refreshTokens]
  );

  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const stored = await storage.loadStoredSession();

      if (cancelled) {
        return;
      }

      if (!stored || (!stored.accessToken && !stored.refreshToken)) {
        tokensRef.current = null;
        setUser(null);
        setStatus('unauthenticated');
        return;
      }

      tokensRef.current = {
        accessToken: stored.accessToken,
        refreshToken: stored.refreshToken,
      };

      const validate = async (): Promise<
        { user: AuthUser } | { error: 'invalid' | 'unreachable' }
      > => {
        try {
          let accessToken = tokensRef.current?.accessToken;

          if (!accessToken) {
            const refreshed = await refreshTokens();

            if (!refreshed) {
              return { error: 'invalid' };
            }

            accessToken = refreshed.accessToken;
          }

          const me = await authApi.me(accessToken);
          return { user: me };
        } catch (error) {
          if (!(error instanceof ApiError)) {
            return { error: 'unreachable' };
          }

          if (error.status !== 401) {
            return { error: 'unreachable' };
          }

          try {
            const refreshed = await refreshTokens();

            if (!refreshed) {
              return { error: 'invalid' };
            }

            const me = await authApi.me(refreshed.accessToken);
            return { user: me };
          } catch (refreshError) {
            if (
              refreshError instanceof ApiError &&
              (refreshError.status === 400 || refreshError.status === 401)
            ) {
              return { error: 'invalid' };
            }

            return { error: 'unreachable' };
          }
        }
      };

      const result = await validate();

      if (cancelled) {
        return;
      }

      if ('user' in result) {
        setUser(result.user);
        setStatus('authenticated');

        try {
          await storage.saveUser(result.user);
        } catch (error) {
          console.warn('Failed to update the stored user.', error);
        }

        return;
      }

      if (result.error === 'invalid') {
        await clearLocalSession();
        return;
      }

      if (stored.user) {
        setUser(stored.user);
        setStatus('authenticated');
      } else {
        tokensRef.current = null;
        setUser(null);
        setStatus('unauthenticated');
      }
    };

    void restoreSession();

    return () => {
      cancelled = true;
    };
  }, [clearLocalSession, refreshTokens]);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await authApi.login({
      email: email.trim().toLowerCase(),
      password,
    });

    if (!response.access_token || !response.refresh_token) {
      throw new ApiError(
        'The server did not return a valid session. Please try again.'
      );
    }

    const tokens: AuthTokens = {
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
    };

    tokensRef.current = tokens;
    await persistSession(tokens, response.user);

    if (mountedRef.current) {
      setUser(response.user);
      setStatus('authenticated');
    }
  }, []);

  const signUp = useCallback(
    async (
      fullName: string,
      email: string,
      password: string
    ): Promise<SignUpResult> => {
      const response = await authApi.signup({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });

      const session = response.session;

      if (
        session &&
        typeof session.access_token === 'string' &&
        session.access_token.length > 0 &&
        typeof session.refresh_token === 'string' &&
        session.refresh_token.length > 0
      ) {
        const tokens: AuthTokens = {
          accessToken: session.access_token,
          refreshToken: session.refresh_token,
        };

        tokensRef.current = tokens;
        await persistSession(tokens, response.user);

        if (mountedRef.current) {
          setUser(response.user);
          setStatus('authenticated');
        }

        return {
          requiresEmailConfirmation: false,
          message: response.message,
        };
      }

      return {
        requiresEmailConfirmation: true,
        message:
          response.message ||
          'Registration successful. Check your email to confirm your account, then sign in.',
      };
    },
    []
  );

  const signOut = useCallback(async () => {
    const accessToken = tokensRef.current?.accessToken;

    if (accessToken) {
      try {
        await authApi.logout(accessToken);
      } catch (error) {
        console.warn(
          'The server logout request failed. Clearing the local session instead.',
          error
        );
      }
    }

    await clearLocalSession();
  }, [clearLocalSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signIn,
      signUp,
      signOut,
      authedRequest,
    }),
    [status, user, signIn, signUp, signOut, authedRequest]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }

  return context;
}
