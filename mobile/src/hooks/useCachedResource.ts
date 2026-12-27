import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getApiErrorMessage } from '@/services/api';
import {
  getCached,
  setCached,
  subscribeToCacheInvalidation,
} from '@/services/cache';

interface UseCachedResourceOptions {
  ttlMs?: number;
  enabled?: boolean;
}

interface ResourceState<T> {
  key: string | null;
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
}

export interface CachedResource<T> {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const DEFAULT_TTL_MS = 30_000;

export function useCachedResource<T>(
  key: string | null,
  loader: (() => Promise<T>) | null,
  options: UseCachedResourceOptions = {}
): CachedResource<T> {
  const { ttlMs = DEFAULT_TTL_MS, enabled = true } = options;
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const requestIdRef = useRef(0);

  const [state, setState] = useState<ResourceState<T>>({
    key: null,
    data: null,
    loading: false,
    refreshing: false,
    error: null,
  });

  const run = useCallback(
    async (force: boolean): Promise<void> => {
      const activeKey = key;

      if (!activeKey || !enabled || !loaderRef.current) {
        return;
      }

      const cached = getCached<T>(activeKey);

      if (!force && cached && Date.now() - cached.updatedAt < ttlMs) {
        setState({
          key: activeKey,
          data: cached.value,
          loading: false,
          refreshing: false,
          error: null,
        });
        return;
      }

      const requestId = ++requestIdRef.current;
      const cachedData = cached?.value ?? null;

      setState((previous) => ({
        key: activeKey,
        data:
          previous.key === activeKey && previous.data !== null
            ? previous.data
            : cachedData,
        loading: cachedData === null && previous.key !== activeKey,
        refreshing: cachedData !== null || previous.key === activeKey,
        error: null,
      }));

      try {
        const value = await loaderRef.current();
        setCached(activeKey, value);

        if (requestId !== requestIdRef.current) {
          return;
        }

        setState({
          key: activeKey,
          data: value,
          loading: false,
          refreshing: false,
          error: null,
        });
      } catch (error) {
        if (requestId !== requestIdRef.current) {
          return;
        }

        setState((previous) => ({
          key: activeKey,
          data: previous.key === activeKey ? previous.data : cachedData,
          loading: false,
          refreshing: false,
          error: getApiErrorMessage(error),
        }));
      }
    },
    [enabled, key, ttlMs]
  );

  useFocusEffect(
    useCallback(() => {
      void run(false);
    }, [run])
  );

  useEffect(() => {
    if (!enabled || !key) {
      return;
    }

    return subscribeToCacheInvalidation((prefixes) => {
      const matches =
        prefixes === null ||
        prefixes.some((prefix) => key.startsWith(prefix));

      if (matches) {
        void run(true);
      }
    });
  }, [enabled, key, run]);

  const refresh = useCallback(async (): Promise<void> => {
    await run(true);
  }, [run]);

  const cachedForRender = key ? getCached<T>(key) : null;
  const sameKey = state.key === key;
  const data = sameKey ? state.data : cachedForRender?.value ?? null;

  return {
    data,
    loading: sameKey
      ? state.loading
      : Boolean(key && enabled && cachedForRender === null),
    refreshing: sameKey ? state.refreshing : false,
    error: sameKey ? state.error : null,
    refresh,
  };
}
