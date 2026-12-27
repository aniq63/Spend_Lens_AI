import { invalidateNotificationCaches } from '@/services/cacheKeys';
import { buildQuery, type AuthedRequest } from '@/services/types';
import type {
  NotificationItem,
  NotificationListResponse,
  NotificationMarkAllResponse,
  NotificationUnreadCountResponse,
} from '@/types/notification';

const PREFIX = '/api/v1';

export interface NotificationsQuery {
  limit?: number;
  offset?: number;
  unread_only?: boolean;
}

export function buildNotificationsQuery(query: NotificationsQuery = {}): string {
  return buildQuery({
    limit: query.limit,
    offset: query.offset,
    unread_only: query.unread_only ? 'true' : undefined,
  });
}

export const notificationsApi = {
  list(
    request: AuthedRequest,
    query: NotificationsQuery = {}
  ): Promise<NotificationListResponse> {
    const search = buildNotificationsQuery(query);
    return request<NotificationListResponse>(`${PREFIX}/notifications/${search}`);
  },

  getUnreadCount(
    request: AuthedRequest
  ): Promise<NotificationUnreadCountResponse> {
    return request<NotificationUnreadCountResponse>(
      `${PREFIX}/notifications/unread-count`
    );
  },

  async markRead(
    request: AuthedRequest,
    id: string
  ): Promise<NotificationItem> {
    const notification = await request<NotificationItem>(
      `${PREFIX}/notifications/${id}/read`,
      { method: 'PATCH' }
    );
    invalidateNotificationCaches();
    return notification;
  },

  async markAllRead(request: AuthedRequest): Promise<NotificationMarkAllResponse> {
    const response = await request<NotificationMarkAllResponse>(
      `${PREFIX}/notifications/read-all`,
      { method: 'PATCH' }
    );
    invalidateNotificationCaches();
    return response;
  },

  async remove(request: AuthedRequest, id: string): Promise<void> {
    await request<null>(`${PREFIX}/notifications/${id}`, { method: 'DELETE' });
    invalidateNotificationCaches();
  },
};
