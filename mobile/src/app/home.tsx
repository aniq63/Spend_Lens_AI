import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { AppTabBar } from '@/components/AppTabBar';
import { InitialsAvatar } from '@/components/InitialsAvatar';
import { IconButton } from '@/components/IconButton';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LoadingState } from '@/components/LoadingState';
import { chartPalette, colors, fonts, radius } from '@/constants/theme';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { useAuth } from '@/context/AuthContext';
import { analyticsApi } from '@/services/analytics';
import { cacheKeys } from '@/services/cacheKeys';
import { dashboardApi } from '@/services/dashboard';
import { notificationsApi } from '@/services/notifications';
import { getCategoryIcon, getMerchantIcon } from '@/utils/categories';
import {
  formatDateShort,
  formatHeaderDate,
  formatMoney,
  formatPercentage,
  getCurrentPeriod,
  getGreeting,
  getMonthName,
  getPreviousMonth,
} from '@/utils/format';

const MAX_HOME_CATEGORIES = 5;

function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(Math.max(value, 0), 100);
}

export default function HomeScreen() {
  const router = useRouter();
  const status = useAuthGuard();
  const { authedRequest, user } = useAuth();
  const authenticated = status === 'authenticated';

  const period = useMemo(() => getCurrentPeriod(), []);
  const previousPeriod = useMemo(
    () => getPreviousMonth(period.year, period.month),
    [period]
  );

  const dashboardResource = useCachedResource(
    cacheKeys.dashboard,
    authenticated ? () => dashboardApi.getDashboard(authedRequest) : null,
    { enabled: authenticated, ttlMs: 0 }
  );

  const analyticsResource = useCachedResource(
    cacheKeys.analytics(period.year, period.month),
    authenticated
      ? () =>
          analyticsApi.getAnalytics(authedRequest, {
            year: period.year,
            month: period.month,
          })
      : null,
    { enabled: authenticated, ttlMs: 0 }
  );

  const unreadResource = useCachedResource(
    cacheKeys.unreadCount,
    authenticated
      ? () => notificationsApi.getUnreadCount(authedRequest)
      : null,
    { enabled: authenticated }
  );

  const [pullRefreshing, setPullRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setPullRefreshing(true);

    try {
      await Promise.all([
        dashboardResource.refresh(),
        analyticsResource.refresh(),
        unreadResource.refresh(),
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }, [analyticsResource, dashboardResource, unreadResource]);

  const dashboard = dashboardResource.data;
  const insightMessage = analyticsResource.data?.month_comparison.message ?? null;

  const displayName =
    dashboard?.user.full_name?.trim() ||
    user?.full_name?.trim() ||
    user?.email?.split('@')[0] ||
    'there';
  const firstName = displayName.split(/\s+/)[0] || 'there';

  const currency = dashboard?.spending.currency_code ?? 'USD';
  const greeting = useMemo(() => getGreeting(), []);
  const headerDate = useMemo(() => formatHeaderDate(), []);
  const unreadCount = unreadResource.data?.unread_count ?? 0;

  const previousMonthLabel = getMonthName(previousPeriod.month);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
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
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            onPress={() => router.replace('/profile')}
            style={({ pressed }) => [
              styles.identity,
              pressed && styles.pressed,
            ]}
          >
            <InitialsAvatar name={displayName} size={40} />
            <View style={styles.identityText}>
              <Text style={styles.dateText}>{headerDate}</Text>
              <Text style={styles.greeting} numberOfLines={1}>
                {greeting}, {firstName}
              </Text>
            </View>
          </Pressable>

          <View style={styles.headerActions}>
            <IconButton
              icon="sparkles-outline"
              accessibilityLabel="Open AI assistant"
              onPress={() => router.push('/assistant')}
            />
            <IconButton
              icon="notifications-outline"
              accessibilityLabel="Open notifications"
              onPress={() => router.push('/notifications')}
              badge={unreadCount > 0}
            />
          </View>
        </View>

        <View style={styles.main}>
          {dashboardResource.loading && !dashboard ? (
            <LoadingState message="Loading your dashboard…" />
          ) : null}

          {dashboardResource.error ? (
            <View style={styles.errorBlock}>
              <ErrorBanner
                variant="error"
                message={dashboardResource.error}
              />
              {!dashboard ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void dashboardResource.refresh();
                  }}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.retryLabel}>Retry</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {dashboard ? (
            <>
              <View style={styles.summaryCard}>
                <View style={styles.summaryTop}>
                  <View style={styles.summaryLeft}>
                    <Text style={styles.summaryLabel}>
                      Spent in {getMonthName(period.month)}
                    </Text>
                    <Text style={styles.summaryAmount} numberOfLines={1}>
                      {formatMoney(dashboard.spending.current_month, currency, {
                        compactWhole: true,
                      })}
                    </Text>
                  </View>
                  <View style={styles.receiptPill}>
                    <Text style={styles.receiptPillText}>
                      {dashboard.spending.receipt_count}{' '}
                      {dashboard.spending.receipt_count === 1
                        ? 'receipt'
                        : 'receipts'}
                    </Text>
                  </View>
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryBottom}>
                  <Text style={styles.comparisonText} numberOfLines={2}>
                    {formatPercentage(dashboard.spending.percentage_change)} vs{' '}
                    {previousMonthLabel} (
                    {formatMoney(
                      dashboard.spending.previous_month,
                      currency,
                      { compactWhole: true }
                    )}
                    )
                  </Text>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="Open spending insights"
                    onPress={() => router.replace('/insights')}
                    hitSlop={8}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Text style={styles.summaryLink}>Insights</Text>
                  </Pressable>
                </View>
              </View>

              {insightMessage ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open AI spending insight"
                  onPress={() => router.replace('/insights')}
                  style={({ pressed }) => [
                    styles.insightCard,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.insightIcon}>
                    <Ionicons
                      name="sparkles"
                      size={20}
                      color={colors.textPrimary}
                    />
                  </View>
                  <View style={styles.insightBody}>
                    <View style={styles.insightHeader}>
                      <Text style={styles.insightTitle}>AI Spending Insight</Text>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.onSecondaryContainer}
                      />
                    </View>
                    <Text style={styles.insightText}>{insightMessage}</Text>
                  </View>
                </Pressable>
              ) : null}

              <Card variant="low" padding={16} style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Spending by category</Text>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="See all spending insights"
                    onPress={() => router.replace('/insights')}
                    hitSlop={8}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Text style={styles.sectionLink}>See all</Text>
                  </Pressable>
                </View>

                {dashboard.categories.length === 0 ? (
                  <EmptyState
                    icon="pie-chart-outline"
                    title="No category spending yet"
                    message="Add or scan a receipt to see where your money goes."
                  />
                ) : (
                  <View style={styles.categoryList}>
                    {dashboard.categories
                      .slice(0, MAX_HOME_CATEGORIES)
                      .map((category, index) => {
                        const clamped = clampPercentage(category.percentage);
                        const barColor =
                          chartPalette[index % chartPalette.length];

                        return (
                          <View
                            key={`${category.category_id ?? category.category_name}-${index}`}
                            style={styles.categoryRow}
                          >
                            <View style={styles.categoryIdentity}>
                              <View style={styles.categoryIconBox}>
                                <Ionicons
                                  name={getCategoryIcon(category.category_name)}
                                  size={18}
                                  color={colors.deepNavy}
                                />
                              </View>
                              <Text
                                style={styles.categoryName}
                                numberOfLines={1}
                              >
                                {category.category_name}
                              </Text>
                            </View>

                            <View style={styles.categoryRight}>
                              <View style={styles.progressTrack}>
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${clamped}%` as DimensionValue,
                                      backgroundColor: barColor,
                                    },
                                  ]}
                                />
                              </View>
                              <Text
                                style={styles.categoryAmount}
                                numberOfLines={1}
                              >
                                {formatMoney(category.amount, currency, {
                                  decimals: 0,
                                })}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                  </View>
                )}
              </Card>

              <Card variant="low" padding={16} style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Recent transactions</Text>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="View all transactions"
                    onPress={() => router.replace('/transactions')}
                    hitSlop={8}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Text style={styles.sectionLink}>View all</Text>
                  </Pressable>
                </View>

                {dashboard.recent_transactions.length === 0 ? (
                  <EmptyState
                    icon="receipt-outline"
                    title="No receipts yet"
                    message="Tap the + button to add your first expense."
                  />
                ) : (
                  <View style={styles.transactionList}>
                    {dashboard.recent_transactions.map((transaction) => (
                      <Pressable
                        key={transaction.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Open transaction at ${
                          transaction.merchant_name ?? 'merchant'
                        }`}
                        onPress={() =>
                          router.push({
                            pathname: '/transaction/[id]',
                            params: { id: transaction.id },
                          })
                        }
                        style={({ pressed }) => [
                          styles.transactionRow,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={styles.transactionLeft}>
                          <View style={styles.transactionIcon}>
                            <Ionicons
                              name={getMerchantIcon(transaction.merchant_name)}
                              size={18}
                              color={colors.deepNavy}
                            />
                          </View>
                          <View style={styles.transactionText}>
                            <Text
                              style={styles.transactionMerchant}
                              numberOfLines={1}
                            >
                              {transaction.merchant_name ??
                                transaction.description ??
                                'Unknown merchant'}
                            </Text>
                            <Text
                              style={styles.transactionMeta}
                              numberOfLines={1}
                            >
                              {transaction.category_name ?? 'Uncategorized'} •{' '}
                              {formatDateShort(transaction.receipt_date)}
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.transactionAmount}>
                          {formatMoney(
                            transaction.total,
                            transaction.currency_code,
                            { negative: true }
                          )}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </Card>
            </>
          ) : null}
        </View>
      </ScrollView>

      <AppTabBar active="home" />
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
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 8,
  },
  identity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  identityText: {
    flex: 1,
    gap: 1,
  },
  dateText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  greeting: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.15,
    color: colors.deepNavy,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  main: {
    paddingHorizontal: 20,
    gap: 16,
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
  summaryCard: {
    backgroundColor: colors.deepNavy,
    borderRadius: radius.lg,
    padding: 20,
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryLeft: {
    flex: 1,
    gap: 2,
  },
  summaryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.primaryContainer,
  },
  summaryAmount: {
    fontFamily: fonts.headingExtraBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.5,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  receiptPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.tertiary,
    marginTop: 2,
  },
  receiptPillText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.onTertiary,
    fontVariant: ['tabular-nums'],
  },
  summaryDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginTop: 12,
    marginBottom: 10,
  },
  summaryBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  comparisonText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.primaryContainer,
    fontVariant: ['tabular-nums'],
  },
  summaryLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.secondaryContainer,
    textDecorationLine: 'underline',
  },
  insightCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.secondaryContainer,
  },
  insightIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightBody: {
    flex: 1,
    gap: 2,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  insightTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.onSecondaryContainer,
  },
  insightText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSecondaryContainer,
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.textPrimary,
  },
  sectionLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  categoryList: {
    gap: 10,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  categoryIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryIconBox: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: {
    flexShrink: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  categoryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  progressTrack: {
    width: 68,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceContainerHigh,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  categoryAmount: {
    minWidth: 68,
    maxWidth: 86,
    textAlign: 'right',
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.1,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  transactionList: {
    gap: 8,
  },
  transactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  transactionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  transactionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transactionText: {
    flex: 1,
    gap: 1,
  },
  transactionMerchant: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  transactionMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  transactionAmount: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.7,
  },
});
