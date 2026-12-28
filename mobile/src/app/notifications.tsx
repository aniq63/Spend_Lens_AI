import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';

import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LoadingState } from '@/components/LoadingState';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { getApiErrorMessage } from '@/services/api';
import { notificationsApi } from '@/services/notifications';
import { reportsApi } from '@/services/reports';
import type { MonthlyReport } from '@/types/report';
import type { NotificationItem } from '@/types/notification';
import { formatRelativeTime } from '@/utils/format';

const PAGE_SIZE = 30;

interface NotificationVisual {
  card: string;
  iconBg: string;
  iconColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  meta: string;
  action: string;
}

function getNotificationVisual(type: string): NotificationVisual {
  const normalized = type.toLowerCase();

  if (normalized.includes('report')) {
    return {
      card: colors.primaryContainer,
      iconBg: colors.deepNavy,
      iconColor: colors.white,
      icon: 'document-text-outline',
      title: colors.onPrimaryContainer,
      body: colors.onPrimaryContainer,
      meta: colors.onPrimaryContainer,
      action: colors.onPrimaryContainer,
    };
  }

  if (
    normalized.includes('budget') ||
    normalized.includes('warning') ||
    normalized.includes('alert')
  ) {
    return {
      card: colors.warningContainer,
      iconBg: colors.white,
      iconColor: colors.onWarningContainer,
      icon: 'warning-outline',
      title: colors.onWarningContainer,
      body: colors.onWarningContainer,
      meta: colors.onWarningContainer,
      action: colors.onWarningContainer,
    };
  }

  if (
    normalized.includes('payment') ||
    normalized.includes('recurring') ||
    normalized.includes('subscription') ||
    normalized.includes('bill')
  ) {
    return {
      card: colors.softBlueGrey,
      iconBg: colors.white,
      iconColor: colors.deepNavy,
      icon: 'repeat-outline',
      title: colors.textPrimary,
      body: colors.textSecondary,
      meta: colors.textSecondary,
      action: colors.textSecondary,
    };
  }

  if (
    normalized.includes('anomaly') ||
    normalized.includes('spending') ||
    normalized.includes('insight')
  ) {
    return {
      card: colors.softBlueGrey,
      iconBg: colors.white,
      iconColor: colors.deepNavy,
      icon: 'trending-up-outline',
      title: colors.textPrimary,
      body: colors.textSecondary,
      meta: colors.textSecondary,
      action: colors.textSecondary,
    };
  }

  return {
    card: colors.softBlueGrey,
    iconBg: colors.white,
    iconColor: colors.deepNavy,
    icon: 'notifications-outline',
    title: colors.textPrimary,
    body: colors.textSecondary,
    meta: colors.textSecondary,
    action: colors.textSecondary,
  };
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadedRef = useRef(false);
  const requestIdRef = useRef(0);

  const loadFirstPage = useCallback(
    async (variant: 'initial' | 'refresh' | 'silent') => {
      if (!authenticated) {
        return;
      }

      const requestId = ++requestIdRef.current;

      if (variant === 'initial') {
        setLoading(true);
      }

      if (variant === 'refresh') {
        setRefreshing(true);
        setActionError(null);
      }

      if (variant !== 'silent') {
        setError(null);
      }

      try {
        const response = await notificationsApi.list(authedRequest, {
          limit: PAGE_SIZE,
          offset: 0,
        });

        if (requestId !== requestIdRef.current) {
          return;
        }

        loadedRef.current = true;
        setNotifications(response.notifications);
        setUnreadCount(response.unread_count);
        setTotal(response.total);
        setError(null);
      } catch (loadError) {
        if (requestId !== requestIdRef.current) {
          return;
        }

        if (variant !== 'silent') {
          setError(getApiErrorMessage(loadError));
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);

          if (variant === 'refresh') {
            setLoadingMore(false);
          }
        }
      }
    },
    [authenticated, authedRequest]
  );

  useFocusEffect(
    useCallback(() => {
      if (!authenticated) {
        return undefined;
      }

      setRefreshing(false);
      void loadFirstPage(loadedRef.current ? 'silent' : 'initial');

      return () => {
        requestIdRef.current += 1;
      };
    }, [authenticated, loadFirstPage])
  );

  const handleRefresh = useCallback(() => {
    if (loading) {
      return;
    }

    void loadFirstPage('refresh');
  }, [loadFirstPage, loading]);

  const handleRetry = useCallback(() => {
    setError(null);
    void loadFirstPage('initial');
  }, [loadFirstPage]);

  const handleLoadMore = useCallback(async () => {
    if (
      loading ||
      refreshing ||
      loadingMore ||
      notifications.length === 0 ||
      notifications.length >= total
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    const offset = notifications.length;

    setLoadingMore(true);

    try {
      const response = await notificationsApi.list(authedRequest, {
        limit: PAGE_SIZE,
        offset,
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      setNotifications((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        const appended = response.notifications.filter(
          (item) => !seen.has(item.id)
        );
        return [...previous, ...appended];
      });
      setUnreadCount(response.unread_count);
      setTotal(response.total);
    } catch (loadError) {
      if (requestId === requestIdRef.current) {
        setActionError(getApiErrorMessage(loadError));
      }
    } finally {
      setLoadingMore(false);
    }
  }, [
    authedRequest,
    loading,
    loadingMore,
    notifications.length,
    refreshing,
    total,
  ]);

  const markOneRead = useCallback(
    async (notification: NotificationItem) => {
      if (notification.is_read) {
        return;
      }

      const originalReadAt = notification.read_at;

      setActionError(null);
      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notification.id
            ? {
                ...item,
                is_read: true,
                read_at: item.read_at ?? new Date().toISOString(),
              }
            : item
        )
      );
      setUnreadCount((current) => Math.max(0, current - 1));

      try {
        const updated = await notificationsApi.markRead(
          authedRequest,
          notification.id
        );

        setNotifications((previous) =>
          previous.map((item) => (item.id === updated.id ? updated : item))
        );
      } catch (markError) {
        setNotifications((previous) =>
          previous.map((item) =>
            item.id === notification.id
              ? { ...item, is_read: false, read_at: originalReadAt }
              : item
          )
        );
        setUnreadCount((current) => current + 1);
        setActionError(getApiErrorMessage(markError));
      }
    },
    [authedRequest]
  );

  const handleOpen = useCallback(
    async (notification: NotificationItem) => {
      if (openingId || busyId) {
        return;
      }

      setActionError(null);

      if (!notification.is_read) {
        void markOneRead(notification);
      }

      const referenceType = notification.reference_type?.toLowerCase() ?? '';

      if (referenceType === 'transaction' && notification.reference_id) {
        router.push({
          pathname: '/transaction/[id]',
          params: { id: notification.reference_id },
        });
        return;
      }

      if (referenceType === 'monthly_report' || referenceType === 'report') {
        setOpeningId(notification.id);

        try {
          const reports = notification.reference_id
            ? await reportsApi
                .list(authedRequest, { limit: 60 })
                .catch((): MonthlyReport[] => [])
            : [];
          const match = notification.reference_id
            ? reports.find((report) => report.id === notification.reference_id)
            : undefined;

          if (match) {
            router.push({
              pathname: '/report',
              params: {
                year: String(match.year),
                month: String(match.month),
              },
            });
          } else {
            router.push('/report');
          }
        } finally {
          setOpeningId(null);
        }
      }
    },
    [authedRequest, busyId, markOneRead, openingId, router]
  );

  const handleMarkAll = useCallback(async () => {
    if (markingAll || unreadCount === 0) {
      return;
    }

    const previousNotifications = notifications;
    const previousUnread = unreadCount;
    const readAt = new Date().toISOString();

    setMarkingAll(true);
    setActionError(null);
    setNotifications((previous) =>
      previous.map((item) =>
        item.is_read
          ? item
          : { ...item, is_read: true, read_at: item.read_at ?? readAt }
      )
    );
    setUnreadCount(0);

    try {
      await notificationsApi.markAllRead(authedRequest);
      void loadFirstPage('silent');
    } catch (markError) {
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
      setActionError(getApiErrorMessage(markError));
    } finally {
      setMarkingAll(false);
    }
  }, [
    authedRequest,
    loadFirstPage,
    markingAll,
    notifications,
    unreadCount,
  ]);

  const performDelete = useCallback(
    async (notification: NotificationItem) => {
      if (busyId) {
        return;
      }

      setBusyId(notification.id);
      setActionError(null);

      try {
        await notificationsApi.remove(authedRequest, notification.id);
        setNotifications((previous) =>
          previous.filter((item) => item.id !== notification.id)
        );
        setTotal((current) => Math.max(0, current - 1));

        if (!notification.is_read) {
          setUnreadCount((current) => Math.max(0, current - 1));
        }
      } catch (deleteError) {
        setActionError(getApiErrorMessage(deleteError));
      } finally {
        setBusyId(null);
      }
    },
    [authedRequest, busyId]
  );

  const confirmDelete = useCallback(
    (notification: NotificationItem) => {
      if (busyId || markingAll) {
        return;
      }

      Alert.alert(
        'Delete notification',
        'Remove this notification from your list?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void performDelete(notification);
            },
          },
        ]
      );
    },
    [busyId, markingAll, performDelete]
  );

  const markAllDisabled = markingAll || unreadCount === 0;

  const renderNotification = ({ item }: { item: NotificationItem }) => {
    const palette = getNotificationVisual(item.type);
    const relativeTime = formatRelativeTime(item.created_at);
    const busy = busyId === item.id;
    const opening = openingId === item.id;

    return (
      <View style={[styles.card, { backgroundColor: palette.card }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${
            item.is_read ? '' : 'Unread notification. '
          }${item.title}`}
          accessibilityState={{ busy: opening }}
          disabled={opening || busy}
          onPress={() => {
            void handleOpen(item);
          }}
          style={({ pressed }) => [
            styles.cardMain,
            pressed && !opening && !busy && styles.pressed,
          ]}
        >
          <View
            style={[styles.iconCircle, { backgroundColor: palette.iconBg }]}
          >
            {opening ? (
              <ActivityIndicator size="small" color={palette.iconColor} />
            ) : (
              <Ionicons
                name={palette.icon}
                size={20}
                color={palette.iconColor}
              />
            )}
          </View>

          <View style={styles.cardContent}>
            <View style={styles.titleRow}>
              {!item.is_read ? <View style={styles.unreadDot} /> : null}
              <Text
                style={[styles.cardTitle, { color: palette.title }]}
                numberOfLines={2}
              >
                {item.title}
              </Text>
              {relativeTime ? (
                <Text
                  style={[styles.cardTime, { color: palette.meta }]}
                  numberOfLines={1}
                >
                  {relativeTime}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.cardMessage, { color: palette.body }]}>
              {item.message}
            </Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete notification ${item.title}`}
          accessibilityState={{
            disabled: busy || markingAll,
            busy,
          }}
          disabled={busy || markingAll}
          onPress={() => confirmDelete(item)}
          hitSlop={6}
          style={({ pressed }) => [
            styles.deleteButton,
            pressed && !busy && !markingAll && styles.pressed,
            (busy || markingAll) && styles.deleteDisabled,
          ]}
        >
          {busy ? (
            <ActivityIndicator size="small" color={palette.action} />
          ) : (
            <Ionicons
              name="trash-outline"
              size={16}
              color={palette.action}
            />
          )}
        </Pressable>
      </View>
    );
  };

  const hasBanners = Boolean(error || actionError);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Notifications"
        bordered
        fallbackHref="/profile"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            accessibilityState={{ disabled: markAllDisabled, busy: markingAll }}
            disabled={markAllDisabled}
            onPress={() => {
              void handleMarkAll();
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.markAllButton,
              pressed && !markAllDisabled && styles.pressed,
              markAllDisabled && styles.markAllDisabled,
            ]}
          >
            <Text style={styles.markAllLabel}>
              {markingAll ? 'Marking…' : 'Mark read'}
            </Text>
          </Pressable>
        }
      />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderNotification}
        style={styles.flex}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
          notifications.length === 0 && styles.listContentGrow,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.deepNavy]}
            tintColor={colors.deepNavy}
          />
        }
        onEndReached={() => {
          void handleLoadMore();
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          hasBanners ? (
            <View style={styles.bannerGroup}>
              {error ? (
                <ErrorBanner variant="error" message={error} />
              ) : null}
              {actionError ? (
                <ErrorBanner variant="error" message={actionError} />
              ) : null}
              {error && notifications.length === 0 && !loading ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleRetry}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.retryLabel}>Retry</Text>
                </Pressable>
              ) : null}
            </View>
          ) : undefined
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoading}>
              <ActivityIndicator size="small" color={colors.deepNavy} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState message="Loading notifications…" />
          ) : !error ? (
            <EmptyState
              icon="notifications-outline"
              title="No notifications yet"
              message="Updates about your monthly reports and spending alerts will appear here."
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  markAllButton: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  markAllLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  markAllDisabled: {
    opacity: 0.4,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 12,
  },
  listContentGrow: {
    flexGrow: 1,
  },
  bannerGroup: {
    gap: 8,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  retryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  footerLoading: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: radius.lg,
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 16,
    paddingLeft: 16,
    paddingRight: 8,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContent: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.warmGold,
  },
  cardTitle: {
    flex: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  cardTime: {
    flexShrink: 0,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
  },
  cardMessage: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
  },
  deleteButton: {
    width: 30,
    height: 30,
    marginTop: 16,
    marginRight: 8,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
