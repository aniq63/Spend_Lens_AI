export type ApiErrorKind =
  | 'config'
  | 'network'
  | 'timeout'
  | 'http'
  | 'unauthorized';

interface ApiErrorOptions {
  status?: number | null;
  kind?: ApiErrorKind;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly kind: ApiErrorKind;
  readonly details: unknown;

  constructor(message: string, options: ApiErrorOptions = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? null;
    this.kind = options.kind ?? 'http';
    this.details = options.details;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  accessToken?: string;
  timeoutMs?: number;
}

export function getApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';
  return raw.trim().replace(/\/+$/, '');
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 15000;

function extractErrorMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const record = data as Record<string, unknown>;
  const detail = record.detail;

  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') {
          return item;
        }

        if (item && typeof item === 'object') {
          const entry = item as Record<string, unknown>;
          const rawMessage = entry.msg;
          if (typeof rawMessage !== 'string') {
            return null;
          }

          const location = Array.isArray(entry.loc)
            ? entry.loc
                .filter((part) => part !== 'body' && part !== 'query' && part !== 'path')
                .join('.')
            : '';

          return location ? `${location}: ${rawMessage}` : rawMessage;
        }

        return null;
      })
      .filter((message): message is string => Boolean(message));

    if (messages.length > 0) {
      return messages.join(' ');
    }
  }

  const candidates = ['message', 'error_description', 'error', 'msg'];
  for (const key of candidates) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

function normalizeHttpMessage(status: number, data: unknown): string {
  const extracted = extractErrorMessage(data);
  const lower = extracted?.toLowerCase() ?? '';

  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_grant')
  ) {
    return 'Incorrect email or password. Please try again.';
  }

  if (status === 422 && extracted) {
    return extracted;
  }

  if (status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  if (status >= 500) {
    return 'Something went wrong on the server. Please try again shortly.';
  }

  if (extracted) {
    return extracted;
  }

  return `Request failed with status ${status}. Please try again.`;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();

  if (!baseUrl) {
    throw new ApiError(
      'The API URL is not configured. Set EXPO_PUBLIC_API_BASE_URL in mobile/.env and restart Expo.',
      { kind: 'config' }
    );
  }

  const {
    method = 'GET',
    body,
    formData,
    accessToken,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (formData === undefined && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    const requestBody =
      formData !== undefined
        ? formData
        : body !== undefined
          ? JSON.stringify(body)
          : undefined;

    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: requestBody,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data: unknown = null;

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const message =
        response.status === 401
          ? normalizeHttpMessage(401, data)
          : normalizeHttpMessage(response.status, data);

      throw new ApiError(message, {
        status: response.status,
        kind: response.status === 401 ? 'unauthorized' : 'http',
        details: data,
      });
    }

    return data as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(
        'The request timed out. Check your connection and make sure the backend is running.',
        { kind: 'timeout' }
      );
    }

    throw new ApiError(
      `Can't reach the SpendLens AI server at ${baseUrl}. Check that your phone and computer are on the same Wi-Fi network and that the backend is running.`,
      { kind: 'network', details: error }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export function getApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
}
