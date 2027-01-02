import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { AppTabBar } from '@/components/AppTabBar';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { IconButton } from '@/components/IconButton';
import { InitialsAvatar } from '@/components/InitialsAvatar';
import { LoadingState } from '@/components/LoadingState';
import { chartPalette, colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { analyticsApi } from '@/services/analytics';
import { cacheKeys } from '@/services/cacheKeys';
import {
  canGoToNextMonth,
  formatCompactMoney,
  formatMoney,
  formatMonthShort,
  formatMonthYear,
  formatPercentage,
  getCurrentPeriod,
  getMonthName,
  getNextMonth,
  getPreviousMonth,
  toNumber,
} from '@/utils/format';
import { useAppFontScale } from '@/utils/accessibility';
import type { MonthlyTrendItem } from '@/types/analytics';

const DONUT_SIZE = 144;
const DONUT_VIEW = 100;
const DONUT_RADIUS = 38;
const DONUT_STROKE = 12;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export default function InsightsScreen() {
  const router = useRouter();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';
  const { width } = useWindowDimensions();
  const fontScale = useAppFontScale();
  const donutSize = Math.max(116, Math.min(DONUT_SIZE, Math.round(width * 0.36)));
  const stackBreakdown = width < 340 || fontScale >= 1.3;

  const [selected, setSelected] = useState(() => getCurrentPeriod());
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const analyticsResource = useCachedResource(
    cacheKeys.analytics(selected.year, selected.month),
    authenticated
      ? () =>
          analyticsApi.getAnalytics(authedRequest, {
            year: selected.year,
            month: selected.month,
          })
      : null,
    { enabled: authenticated }
  );

  const analytics = analyticsResource.data;

  const handleRefresh = useCallback(async () => {
    setPullRefreshing(true);

    try {
      await analyticsResource.refresh();
    } finally {
      setPullRefreshing(false);
    }
  }, [analyticsResource]);

  const goPreviousMonth = useCallback(() => {
    setSelected((current) => getPreviousMonth(current.year, current.month));
  }, []);

  const goNextMonth = useCallback(() => {
    setSelected((current) => {
      if (!canGoToNextMonth(current.year, current.month)) {
        return current;
      }

      return getNextMonth(current.year, current.month);
    });
  }, []);

  const previousPeriod = useMemo(
    () => getPreviousMonth(selected.year, selected.month),
    [selected]
  );
  const nextDisabled = !canGoToNextMonth(selected.year, selected.month);

  const openReport = useCallback(() => {
    router.push({
      pathname: '/report',
      params: {
        year: String(selected.year),
        month: String(selected.month),
      },
    });
  }, [router, selected]);

  const currency = analytics?.period.currency_code ?? 'USD';

  const donutSegments = useMemo(() => {
    const categories = analytics?.category_breakdown.categories ?? [];
    const rawPercentages = categories.map((category) =>
      Math.min(Math.max(toNumber(category.percentage), 0), 100)
    );

    return categories.map((category, index) => {
      const rawPercentage = toNumber(category.percentage);
      const usedBefore = rawPercentages
        .slice(0, index)
        .reduce((sum, value) => sum + value, 0);
      const offset = Math.min(usedBefore, 100);
      const remaining = Math.max(100 - offset, 0);
      const clamped = Math.min(rawPercentages[index], remaining);
      const length = (clamped / 100) * DONUT_CIRCUMFERENCE;

      return {
        key: `${category.category_id ?? category.category_name}-${index}`,
        categoryName: category.category_name,
        percentage: rawPercentage,
        amount: category.amount,
        color: chartPalette[index % chartPalette.length],
        dashArray: `${length} ${Math.max(DONUT_CIRCUMFERENCE - length, 0)}`,
        dashOffset: -(offset / 100) * DONUT_CIRCUMFERENCE,
      };
    });
  }, [analytics]);

  const trendGeometry = useMemo(() => {
    const months: MonthlyTrendItem[] = analytics?.spending_trend.months ?? [];
    const count = months.length;
    const chartWidth = Math.max(width - 72, 240);
    const chartHeight = Math.round((chartWidth * 110) / 310);
    const left = 15;
    const right = 295;
    const top = 14;
    const bottom = 78;

    if (count === 0) {
      return {
        chartWidth,
        chartHeight,
        points: [] as {
          x: number;
          y: number;
          label: string;
          last: boolean;
        }[],
        linePath: '',
        areaPath: '',
      };
    }

    const totals = months.map((item) => toNumber(item.total_spending));
    const maxValue = Math.max(...totals, 0);
    const step = count > 1 ? (right - left) / (count - 1) : 0;
    const startX = count > 1 ? left : (left + right) / 2;

    const points = months.map((item, index) => {
      const value = totals[index];
      const x = startX + step * index;
      const y =
        maxValue > 0 ? bottom - (value / maxValue) * (bottom - top) : bottom;

      return {
        x,
        y,
        label: item.label,
        last: index === count - 1,
      };
    });

    const linePath = points
      .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
      .join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    const areaPath = `${linePath} L ${last.x} ${bottom} L ${first.x} ${bottom} Z`;

    return { chartWidth, chartHeight, points, linePath, areaPath };
  }, [analytics, width]);

  const comparison = analytics?.month_comparison;
  const comparisonChange =
    comparison && comparison.percentage_change !== null
      ? toNumber(comparison.percentage_change)
      : null;
  const comparisonSecondary = comparison
    ? `${formatMoney(comparison.current_amount, currency, {
        compactWhole: true,
      })} in ${getMonthName(selected.month)} vs ${formatMoney(
        comparison.previous_amount,
        currency,
        { compactWhole: true }
      )} in ${getMonthName(previousPeriod.month)}`
    : null;

  const categories = analytics?.category_breakdown.categories ?? [];
  const topMerchants = analytics?.top_merchants ?? [];
  const trendMonths = analytics?.spending_trend.months ?? [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Analytics</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open monthly report"
          onPress={openReport}
          style={({ pressed }) => [
            styles.reportButton,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="document-text-outline"
            size={16}
            color={colors.deepNavy}
          />
          <Text style={styles.reportButtonLabel}>Report</Text>
        </Pressable>
      </View>

      <View style={styles.monthSelector}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel="Previous month"
          onPress={goPreviousMonth}
          size={36}
          iconSize={18}
        />
        <Text style={styles.monthLabel}>
          {formatMonthYear(selected.year, selected.month)}
        </Text>
        <IconButton
          icon="chevron-forward"
          accessibilityLabel="Next month"
          onPress={goNextMonth}
          size={36}
          iconSize={18}
          disabled={nextDisabled}
        />
      </View>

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
        {analyticsResource.loading && !analytics ? (
          <LoadingState message="Loading your analytics…" />
        ) : null}

        {analyticsResource.error ? (
          <View style={styles.errorBlock}>
            <ErrorBanner variant="error" message={analyticsResource.error} />
            {!analytics ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void analyticsResource.refresh();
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

        {analytics ? (
          <>
            <Card variant="cream" padding={16} style={styles.comparisonCard}>
              <View style={styles.comparisonText}>
                <Text style={styles.comparisonLabel}>Month-over-Month</Text>
                <Text style={styles.comparisonTitle}>
                  {comparison?.message ??
                    'Not enough spending data to compare categories yet.'}
                </Text>
                {comparisonSecondary ? (
                  <Text style={styles.comparisonSubtitle}>
                    {comparisonSecondary}
                  </Text>
                ) : null}
              </View>

              {comparisonChange !== null ? (
                <View style={styles.comparisonBadge}>
                  <Text style={styles.comparisonBadgeText}>
                    {formatPercentage(comparisonChange)}
                  </Text>
                </View>
              ) : null}
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Category Breakdown</Text>
                <Text style={styles.sectionMeta}>
                  {getMonthName(selected.month)}
                </Text>
              </View>

              {categories.length === 0 ? (
                <EmptyState
                  icon="pie-chart-outline"
                  title="No category spending yet"
                  message={`No expenses in ${getMonthName(
                    selected.month
                  )} ${selected.year} for ${currency}.`}
                />
              ) : (
                <View
                  style={[
                    styles.breakdownRow,
                    stackBreakdown && styles.breakdownRowStacked,
                  ]}
                >
                  <View
                    style={[
                      styles.donutWrap,
                      { width: donutSize, height: donutSize },
                    ]}
                  >
                    <Svg
                      width={donutSize}
                      height={donutSize}
                      viewBox={`0 0 ${DONUT_VIEW} ${DONUT_VIEW}`}
                      accessibilityLabel="Category spending donut chart"
                    >
                      <G rotation={-90} origin="50, 50">
                        <Circle
                          cx={50}
                          cy={50}
                          r={DONUT_RADIUS}
                          fill="none"
                          stroke={colors.surfaceContainerHigh}
                          strokeWidth={DONUT_STROKE}
                          strokeLinecap="round"
                        />
                        {donutSegments.map((segment) => (
                          <Circle
                            key={segment.key}
                            cx={50}
                            cy={50}
                            r={DONUT_RADIUS}
                            fill="none"
                            stroke={segment.color}
                            strokeWidth={DONUT_STROKE}
                            strokeDasharray={segment.dashArray}
                            strokeDashoffset={segment.dashOffset}
                            strokeLinecap="round"
                          />
                        ))}
                      </G>
                    </Svg>

                    <View
                      pointerEvents="none"
                      style={[
                        styles.donutCenter,
                        { paddingHorizontal: Math.round(donutSize * 0.16) },
                      ]}
                    >
                      <Text
                        style={styles.donutTotal}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                      >
                        {formatCompactMoney(
                          analytics.category_breakdown.total_spending,
                          currency
                        )}
                      </Text>
                      <Text style={styles.donutCaption}>Total</Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.legend,
                      stackBreakdown && styles.legendStacked,
                    ]}
                  >
                    {donutSegments.map((segment) => (
                      <View key={segment.key} style={styles.legendRow}>
                        <View style={styles.legendNameWrap}>
                          <View
                            style={[
                              styles.legendDot,
                              { backgroundColor: segment.color },
                            ]}
                          />
                          <Text
                            style={styles.legendName}
                            numberOfLines={1}
                          >
                            {segment.categoryName}
                          </Text>
                        </View>
                        <Text style={styles.legendValue} numberOfLines={1}>
                          {Math.round(segment.percentage)}%
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  {trendMonths.length > 0
                    ? `${trendMonths.length}-Month Trend`
                    : 'Spending Trend'}
                </Text>
                <Text style={styles.sectionMetaAccent}>
                  Avg{' '}
                  {formatMoney(
                    analytics.spending_trend.average_monthly_spending,
                    currency,
                    { compactWhole: true }
                  )}
                  /mo
                </Text>
              </View>

              {trendGeometry.points.length === 0 ? (
                <EmptyState
                  icon="trending-up-outline"
                  title="No trend data yet"
                  message="Add a few receipts to see your spending trend."
                />
              ) : (
                <Svg
                  width={trendGeometry.chartWidth}
                  height={trendGeometry.chartHeight}
                  viewBox="0 0 310 110"
                  accessibilityLabel="Monthly spending trend line chart"
                >
                  <Defs>
                    <LinearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#193B69" stopOpacity={0.18} />
                      <Stop offset="1" stopColor="#193B69" stopOpacity={0} />
                    </LinearGradient>
                  </Defs>

                  <Path d={trendGeometry.areaPath} fill="url(#trendFill)" />
                  <Path
                    d={trendGeometry.linePath}
                    fill="none"
                    stroke={colors.deepNavy}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {trendGeometry.points.map((point, index) => (
                    <Circle
                      key={`point-${point.label}-${index}`}
                      cx={point.x}
                      cy={point.y}
                      r={point.last ? 5 : 4}
                      fill={point.last ? colors.warmGold : colors.deepNavy}
                      stroke={point.last ? colors.white : 'none'}
                      strokeWidth={point.last ? 2 : 0}
                    />
                  ))}

                  {trendGeometry.points.map((point, index) => (
                    <SvgText
                      key={`label-${point.label}-${index}`}
                      x={point.x}
                      y={106}
                      fontSize={10 * fontScale}
                      fontFamily={fonts.body}
                      fontWeight={point.last ? '700' : '400'}
                      fill={point.last ? colors.deepNavy : colors.textSecondary}
                      textAnchor="middle"
                    >
                      {point.label}
                    </SvgText>
                  ))}
                </Svg>
              )}
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <Text style={styles.sectionTitle}>Top Merchants</Text>

              {topMerchants.length === 0 ? (
                <EmptyState
                  icon="storefront-outline"
                  title="No merchant spending yet"
                  message={`No merchants recorded in ${formatMonthShort(
                    selected.year,
                    selected.month
                  )} for ${currency}.`}
                />
              ) : (
                <View style={styles.merchantList}>
                  {topMerchants.map((merchant, index) => (
                    <View key={merchant.merchant_id} style={styles.merchantRow}>
                      <View style={styles.merchantLeft}>
                        <InitialsAvatar
                          name={merchant.merchant_name}
                          size={32}
                          colorIndex={index}
                        />
                        <View style={styles.merchantText}>
                          <Text
                            style={styles.merchantName}
                            numberOfLines={1}
                          >
                            {merchant.merchant_name}
                          </Text>
                          <Text style={styles.merchantMeta} numberOfLines={1}>
                            {merchant.visits}{' '}
                            {merchant.visits === 1 ? 'visit' : 'visits'} · avg{' '}
                            {formatMoney(
                              merchant.average_spending,
                              currency,
                              { compactWhole: true }
                            )}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.merchantAmount} numberOfLines={1}>
                        {formatMoney(merchant.total_spending, currency, {
                          compactWhole: true,
                        })}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>

      <AppTabBar active="insights" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerTitle: {
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
    color: colors.deepNavy,
  },
  reportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  reportButtonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  monthLabel: {
    minWidth: 150,
    textAlign: 'center',
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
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
  comparisonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  comparisonText: {
    flex: 1,
    gap: 2,
  },
  comparisonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.onSecondaryContainer,
  },
  comparisonTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.onSecondaryContainer,
  },
  comparisonSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.onSecondaryContainer,
  },
  comparisonBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.warmGold,
  },
  comparisonBadgeText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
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
  sectionMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  sectionMetaAccent: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  breakdownRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 14,
  },
  donutWrap: {
    aspectRatio: 1,
    flexShrink: 0,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutTotal: {
    maxWidth: '100%',
    textAlign: 'center',
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  donutCaption: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  legend: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  legendStacked: {
    flex: 0,
    alignSelf: 'stretch',
    width: '100%',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  legendNameWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendName: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textPrimary,
  },
  legendValue: {
    flexShrink: 0,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  merchantList: {
    gap: 8,
  },
  merchantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  merchantLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  merchantText: {
    flex: 1,
    gap: 1,
  },
  merchantName: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  merchantMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  merchantAmount: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.7,
  },
});
