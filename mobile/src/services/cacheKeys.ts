import { invalidateCache } from '@/services/cache';

export const cacheKeys = {
  dashboard: 'dashboard',
  analytics: (year: number, month: number, currencyCode?: string, merchantLimit?: number) =>
    `analytics:${year}-${month}:${currencyCode ?? 'pref'}:${merchantLimit ?? 5}`,
  transactionsList: (queryKey: string) => `transactions:list:${queryKey}`,
  transactionDetail: (id: string) => `transactions:detail:${id}`,
  notificationsList: (queryKey: string) => `notifications:list:${queryKey}`,
  unreadCount: 'notifications:unread',
  conversationsList: (queryKey: string) => `assistant:conversations:${queryKey}`,
  conversation: (id: string) => `assistant:conversation:${id}`,
  report: (year: number, month: number) => `reports:report:${year}-${month}`,
  reportsList: (queryKey: string) => `reports:list:${queryKey}`,
  categories: 'preferences:categories',
  currencies: 'preferences:currencies',
  preferencesOverview: 'preferences:overview',
  currencyPreference: 'preferences:currency',
} as const;

export function invalidateTransactionCaches(): void {
  invalidateCache('transactions', 'dashboard', 'analytics', 'reports:');
}

export function invalidateReportCaches(): void {
  invalidateCache('reports:', 'notifications');
}

export function invalidateNotificationCaches(): void {
  invalidateCache('notifications');
}

export function invalidateAssistantCaches(conversationId?: string): void {
  invalidateCache('assistant:conversations');

  if (conversationId) {
    invalidateCache(`assistant:conversation:${conversationId}`);
  } else {
    invalidateCache('assistant:conversation:');
  }
}

export function invalidatePreferenceCaches(): void {
  invalidateCache('preferences:', 'dashboard', 'analytics');
}
