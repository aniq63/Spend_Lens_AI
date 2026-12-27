interface CacheEntry {
  value: unknown;
  updatedAt: number;
}

const store = new Map<string, CacheEntry>();

type CacheInvalidationListener = (prefixes: string[] | null) => void;

const invalidationListeners = new Set<CacheInvalidationListener>();

export function subscribeToCacheInvalidation(
  listener: CacheInvalidationListener
): () => void {
  invalidationListeners.add(listener);

  return () => {
    invalidationListeners.delete(listener);
  };
}

function notifyInvalidation(prefixes: string[] | null): void {
  for (const listener of Array.from(invalidationListeners)) {
    listener(prefixes);
  }
}

export function getCached<T>(key: string): { value: T; updatedAt: number } | null {
  const entry = store.get(key);

  if (!entry) {
    return null;
  }

  return { value: entry.value as T, updatedAt: entry.updatedAt };
}

export function setCached<T>(key: string, value: T): void {
  store.set(key, { value, updatedAt: Date.now() });
}

export function invalidateCache(...prefixes: string[]): void {
  if (prefixes.length === 0) {
    store.clear();
    notifyInvalidation(null);
    return;
  }

  for (const key of Array.from(store.keys())) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) {
      store.delete(key);
    }
  }

  notifyInvalidation(prefixes);
}

export function clearCache(): void {
  store.clear();
}
