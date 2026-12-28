import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { AppTabBar } from '@/components/AppTabBar';
import { Card } from '@/components/Card';
import { ErrorBanner } from '@/components/ErrorBanner';
import { InitialsAvatar } from '@/components/InitialsAvatar';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { useAuth } from '@/context/AuthContext';
import { cacheKeys } from '@/services/cacheKeys';
import { notificationsApi } from '@/services/notifications';
import { preferencesApi } from '@/services/preferences';
import { clearCache } from '@/services/cache';

interface PreferencesOverview {
  currencyCode: string;
  currencyName: string;
  currencySymbol: string;
  selectedCategoryCount: number;
  totalCategoryCount: number;
}

export default function ProfileScreen() {
  const router = useRouter();
  const status = useAuthGuard();
  const { user, signOut, authedRequest } = useAuth();
  const authenticated = status === 'authenticated';

  const [signingOut, setSigningOut] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const preferencesResource = useCachedResource<PreferencesOverview>(
    cacheKeys.preferencesOverview,
    authenticated
      ? async () => {
          const [preference, currencies, categories] = await Promise.all([
            preferencesApi.getCurrencyPreference(authedRequest),
            preferencesApi.getCurrencies(authedRequest),
            preferencesApi.getCategories(authedRequest),
          ]);
          const currencyCode = preference.preferred_currency_code;
          const currency = currencies.find((item) => item.code === currencyCode);

          return {
            currencyCode,
            currencyName: currency?.name ?? currencyCode,
            currencySymbol: currency?.symbol ?? '',
            selectedCategoryCount: categories.filter((item) => item.is_selected)
              .length,
            totalCategoryCount: categories.length,
          };
        }
      : null,
    { enabled: authenticated }
  );

  const unreadResource = useCachedResource(
    cacheKeys.unreadCount,
    authenticated
      ? () => notificationsApi.getUnreadCount(authedRequest)
      : null,
    { enabled: authenticated }
  );

  const handleRefresh = useCallback(async () => {
    setPullRefreshing(true);

    try {
      await Promise.all([
        preferencesResource.refresh(),
        unreadResource.refresh(),
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }, [preferencesResource, unreadResource]);

  const handleSignOut = useCallback(() => {
    if (signingOut) {
      return;
    }

    Alert.alert(
      'Sign out',
      'You will need to sign in again to access your receipts and reports.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSigningOut(true);

              try {
                await signOut();
                clearCache();
              } finally {
                setSigningOut(false);
                router.replace('/onboarding');
              }
            })();
          },
        },
      ]
    );
  }, [router, signOut, signingOut]);

  const displayName = user?.full_name?.trim() || user?.email || 'SpendLens user';
  const email = user?.email ?? '';
  const overview = preferencesResource.data;
  const unreadCount = unreadResource.data?.unread_count ?? 0;

  const currencyValue = overview
    ? `${overview.currencyCode} ${overview.currencySymbol} · ${overview.currencyName}`
    : 'Manage';

  const categoryValue = overview
    ? overview.totalCategoryCount > 0
      ? `${overview.selectedCategoryCount} of ${overview.totalCategoryCount} selected`
      : 'No categories available'
    : 'Manage';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Profile" showBack={false} bordered />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handleRefresh}
            colors={[colors.deepNavy]}
            tintColor={colors.deepNavy}
          />
        }
      >
        <Card variant="low" padding={20} style={styles.identityCard}>
          <InitialsAvatar name={displayName} size={56} />
          <View style={styles.identityText}>
            <Text style={styles.name} numberOfLines={2}>
              {displayName}
            </Text>
            {email ? (
              <Text style={styles.email} numberOfLines={1}>
                {email}
              </Text>
            ) : null}
          </View>
        </Card>

        {preferencesResource.error ? (
          <View style={styles.errorBlock}>
            <ErrorBanner
              variant="error"
              message={preferencesResource.error}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void preferencesResource.refresh();
              }}
              style={({ pressed }) => [
                styles.retryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.retryLabel}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Preferences</Text>

          <Card variant="low" padding={16} style={styles.listCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit primary currency"
              onPress={() => router.push('/preferences')}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name="cash-outline"
                  size={20}
                  color={colors.deepNavy}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Primary currency</Text>
                <Text style={styles.rowValue} numberOfLines={1}>
                  {preferencesResource.loading && !overview
                    ? 'Loading…'
                    : currencyValue}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit expense categories"
              onPress={() => router.push('/preferences')}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name="pricetags-outline"
                  size={20}
                  color={colors.deepNavy}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Expense categories</Text>
                <Text style={styles.rowValue} numberOfLines={1}>
                  {preferencesResource.loading && !overview
                    ? 'Loading…'
                    : categoryValue}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          </Card>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Tools</Text>

          <Card variant="low" padding={16} style={styles.listCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open notifications"
              onPress={() => router.push('/notifications')}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name="notifications-outline"
                  size={20}
                  color={colors.deepNavy}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Notifications</Text>
                <Text style={styles.rowValue}>
                  {unreadCount > 0
                    ? `${unreadCount} unread`
                    : 'All caught up'}
                </Text>
              </View>
              {unreadCount > 0 ? (
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              ) : null}
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open AI assistant"
              onPress={() => router.push('/assistant')}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name="sparkles-outline"
                  size={20}
                  color={colors.deepNavy}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>AI Assistant</Text>
                <Text style={styles.rowValue}>Ask about your spending</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open monthly report"
              onPress={() => router.push('/report')}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name="document-text-outline"
                  size={20}
                  color={colors.deepNavy}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Monthly Report</Text>
                <Text style={styles.rowValue}>
                  Generate and share a PDF summary
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          </Card>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          accessibilityState={{ disabled: signingOut, busy: signingOut }}
          disabled={signingOut}
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.signOutButton,
            pressed && !signingOut && styles.signOutPressed,
            signingOut && styles.signOutDisabled,
          ]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.signOutLabel}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Text>
        </Pressable>

        <Text style={styles.footerText}>SpendLens AI</Text>
      </ScrollView>

      <AppTabBar active="profile" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 20,
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.textPrimary,
  },
  email: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  errorBlock: {
    gap: 10,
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
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  listCard: {
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  rowValue: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.divider,
  },
  countBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textPrimary,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    backgroundColor: colors.errorContainer,
  },
  signOutPressed: {
    opacity: 0.75,
  },
  signOutDisabled: {
    opacity: 0.6,
  },
  signOutLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.error,
  },
  footerText: {
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
