import * as SecureStore from 'expo-secure-store';

import type { AuthTokens, AuthUser, StoredSession } from '@/types/auth';

const ACCESS_TOKEN_KEY = 'spendlens.accessToken';
const REFRESH_TOKEN_KEY = 'spendlens.refreshToken';
const USER_KEY = 'spendlens.user';

async function readItem(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch (error) {
    console.warn(`Failed to read secure storage key "${key}".`, error);
    return null;
  }
}

export async function saveTokens(tokens: AuthTokens): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

export async function saveUser(user: AuthUser): Promise<void> {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
}

export async function saveSession(
  tokens: AuthTokens,
  user: AuthUser
): Promise<void> {
  await Promise.all([saveTokens(tokens), saveUser(user)]);
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    readItem(ACCESS_TOKEN_KEY),
    readItem(REFRESH_TOKEN_KEY),
    readItem(USER_KEY),
  ]);

  if (!accessToken && !refreshToken) {
    return null;
  }

  let user: AuthUser | null = null;

  if (rawUser) {
    try {
      const parsed: unknown = JSON.parse(rawUser);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as AuthUser).id === 'string' &&
        typeof (parsed as AuthUser).email === 'string'
      ) {
        user = parsed as AuthUser;
      }
    } catch (error) {
      console.warn('Failed to parse stored user.', error);
    }
  }

  return {
    accessToken: accessToken ?? '',
    refreshToken: refreshToken ?? '',
    user,
  };
}

export async function clearStoredSession(): Promise<void> {
  const results = await Promise.allSettled([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
  ]);

  for (const result of results) {
    if (result.status === 'rejected') {
      console.warn('Failed to clear a secure storage key.', result.reason);
    }
  }
}
