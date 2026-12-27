export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  reference_id: string | null;
  reference_type: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  notifications: NotificationItem[];
  unread_count: number;
  total: number;
}

export interface NotificationUnreadCountResponse {
  unread_count: number;
}

export interface NotificationMarkAllResponse {
  message: string;
  updated_count: number;
}
