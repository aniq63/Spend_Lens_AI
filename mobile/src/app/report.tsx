import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { ErrorBanner } from '@/components/ErrorBanner';
import { LoadingState } from '@/components/LoadingState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SelectSheet, type SelectOption } from '@/components/SelectSheet';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { ApiError, getApiErrorMessage } from '@/services/api';
import { reportsApi } from '@/services/reports';
import type { Money } from '@/types/common';
import type { MonthlyReport } from '@/types/report';
import {
  formatDateShort,
  formatMoney,
  formatMonthYear,
  formatPercentage,
  formatPeriodShort,
  getCurrentPeriod,
  getMonthName,
  getMonthShort,
  getPreviousMonth,
  toNumber,
} from '@/utils/format';

interface SelectedPeriod {
  year: number;
  month: number;
}

function parsePeriodParams(
  yearParam?: string,
  monthParam?: string
): SelectedPeriod {
  const now = getCurrentPeriod();
  const year = Number(yearParam);
  const month = Number(monthParam);

  if (
    yearParam === undefined ||
    monthParam === undefined ||
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    year < 2000 ||
    month < 1 ||
    month > 12
  ) {
    return now;
  }

  if (year > now.year || (year === now.year && month > now.month)) {
    return now;
  }

  return { year, month };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReportHtml(report: MonthlyReport): string {
  const currency = report.metrics?.currency ?? '';
  const money = (
    value: Money | null | undefined,
    compactWhole = false,
    code = currency
  ) => escapeHtml(formatMoney(value, code, { compactWhole }));
  const total = toNumber(report.total_spending);
  const breakdown = report.metrics?.category_breakdown ?? [];
  const topCategory = breakdown[0] ?? null;
  const periodLabel = `${getMonthName(report.month)} ${report.year}`;
  const generatedOn = report.generated_at ?? report.created_at;
  const comparison =
    report.percentage_change !== null && report.percentage_change !== undefined
      ? `${escapeHtml(formatPercentage(report.percentage_change))} vs previous month`
      : 'No prior-month comparison';

  const summaryCards: [string, string, string][] = [
    [
      'Total spending',
      money(report.total_spending, true),
      comparison,
    ],
    [
      'Top category',
      topCategory ? escapeHtml(topCategory.category_name) : 'No categorized spending',
      topCategory
        ? `${money(topCategory.amount, true)}${
            total > 0
              ? ` (${escapeHtml(
                  formatPercentage((toNumber(topCategory.amount) / total) * 100, {
                    signed: false,
                  })
                )})`
              : ''
          }`
        : '',
    ],
    [
      'Receipts scanned',
      String(report.transaction_count),
      `${report.metrics?.previous_month_receipt_count ?? 0} in the previous month`,
    ],
    [
      'Biggest single purchase',
      money(report.biggest_expense),
      '',
    ],
    [
      'Daily average spend',
      money(report.daily_average),
      `Across ${report.metrics?.calendar_days_elapsed ?? 0} days`,
    ],
    [
      'Previous month spending',
      report.previous_month_spending !== null &&
      report.previous_month_spending !== undefined
        ? money(report.previous_month_spending, true)
        : '&mdash;',
      '',
    ],
  ];

  const summaryHtml = summaryCards
    .map(
      ([label, value, sub]) => `
        <div class="stat">
          <p class="stat-label">${label}</p>
          <p class="stat-value">${value}</p>
          ${sub ? `<p class="stat-sub">${sub}</p>` : ''}
        </div>`
    )
    .join('');

  const highlightLines: string[] = [];

  for (const highlight of report.highlights ?? []) {
    const title = escapeHtml(highlight.title || highlight.type || 'Highlight');
    const code = highlight.currency ?? currency;

    if (highlight.type === 'top_category' && highlight.category) {
      highlightLines.push(
        `${title}: <strong>${escapeHtml(highlight.category)}</strong> &mdash; ${money(
          highlight.amount,
          true,
          code
        )}`
      );
    } else if (
      highlight.type === 'monthly_comparison' &&
      highlight.percentage_change !== undefined
    ) {
      const direction = highlight.direction
        ? ` (${escapeHtml(highlight.direction)})`
        : '';
      highlightLines.push(
        `${title}: <strong>${escapeHtml(
          formatPercentage(highlight.percentage_change)
        )}</strong>${direction}`
      );
    } else if (
      highlight.type === 'biggest_expense' &&
      highlight.amount !== undefined
    ) {
      highlightLines.push(
        `${title}: <strong>${money(highlight.amount, false, code)}</strong>`
      );
    } else {
      highlightLines.push(title);
    }
  }

  const highlightsHtml = highlightLines.length
    ? `<section class="card">
        <h2>Report Highlights</h2>
        <ul>${highlightLines.map((line) => `<li>${line}</li>`).join('')}</ul>
      </section>`
    : '';

  const aiSummary = report.ai_summary?.trim();
  const aiSummaryHtml = aiSummary
    ? `<section class="ai-card">
        <h2>AI Monthly Summary</h2>
        <p>${escapeHtml(aiSummary)}</p>
      </section>`
    : '';

  const breakdownHtml = breakdown.length
    ? `<section class="card">
        <h2>Category Breakdown</h2>
        <table>
          <thead>
            <tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th></tr>
          </thead>
          <tbody>
            ${breakdown
              .map((item) => {
                const share =
                  total > 0 ? (toNumber(item.amount) / total) * 100 : 0;
                return `<tr>
                  <td>${escapeHtml(item.category_name)}</td>
                  <td class="num">${money(item.amount, true)}</td>
                  <td class="num">${escapeHtml(
                    formatPercentage(share, { signed: false })
                  )}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SpendLens AI Monthly Report - ${escapeHtml(periodLabel)}</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 28px;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
        color: #161C22;
        background: #FFFFFF;
        font-size: 13px;
        line-height: 1.5;
      }
      .brand { color: #D4943A; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin: 0 0 4px; }
      h1 { color: #193B69; font-size: 26px; line-height: 1.2; margin: 0; }
      .period { color: #43474F; margin: 4px 0 20px; }
      .stats { display: flex; flex-wrap: wrap; justify-content: space-between; margin-bottom: 18px; }
      .stat { width: 48%; background: #EAF0F8; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
      .stat-label { margin: 0; color: #43474F; font-size: 11px; font-weight: 600; letter-spacing: 0.03em; }
      .stat-value { margin: 3px 0 0; color: #193B69; font-size: 18px; font-weight: 700; }
      .stat-sub { margin: 2px 0 0; color: #43474F; font-size: 11px; }
      .ai-card { background: #FFEEDE; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
      .ai-card h2 { margin: 0 0 6px; color: #2A1800; font-size: 15px; }
      .ai-card p { margin: 0; color: #2A1800; white-space: pre-line; }
      .card { background: #EAF0F8; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
      .card h2 { margin: 0 0 8px; color: #193B69; font-size: 15px; }
      ul { margin: 0; padding-left: 18px; }
      li { margin: 3px 0; }
      table { width: 100%; border-collapse: collapse; }
      th { text-align: left; font-size: 11px; color: #43474F; font-weight: 600; padding: 0 0 6px; border-bottom: 1px solid #C4C6D0; }
      td { padding: 6px 0; border-bottom: 1px solid #D4DBE2; }
      tr:last-child td { border-bottom: none; }
      th.num, td.num { text-align: right; white-space: nowrap; }
      .footer { margin-top: 18px; color: #43474F; font-size: 11px; }
    </style>
  </head>
  <body>
    <p class="brand">SpendLens AI</p>
    <h1>Monthly Report</h1>
    <p class="period">${escapeHtml(periodLabel)}</p>

    <section class="stats">${summaryHtml}</section>

    ${aiSummaryHtml}
    ${highlightsHtml}
    ${breakdownHtml}

    <p class="footer">
      Calculated from receipts saved in SpendLens AI between
      ${escapeHtml(formatDateShort(report.period_start))} and
      ${escapeHtml(formatDateShort(report.period_end))}, in ${escapeHtml(
        currency
      )}. Generated ${escapeHtml(formatDateShort(generatedOn))}.
    </p>
  </body>
</html>`;
}

interface MetricCardProps {
  label: string;
  value: string;
  subtitle: string;
  variant?: 'navy' | 'light';
  valueLines?: number;
}

function MetricCard({
  label,
  value,
  subtitle,
  variant = 'light',
  valueLines = 1,
}: MetricCardProps) {
  const isNavy = variant === 'navy';

  return (
    <View
      style={[
        styles.metricCard,
        isNavy ? styles.metricCardNavy : styles.metricCardLight,
      ]}
    >
      <Text
        style={[
          styles.metricLabel,
          isNavy ? styles.metricLabelNavy : styles.metricLabelLight,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.metricValue,
          isNavy ? styles.metricValueNavy : styles.metricValueLight,
        ]}
        numberOfLines={valueLines}
        adjustsFontSizeToFit={valueLines === 1}
        minimumFontScale={0.7}
      >
        {value}
      </Text>
      <Text
        style={[
          styles.metricSubtitle,
          isNavy ? styles.metricSubtitleNavy : styles.metricSubtitleLight,
        ]}
        numberOfLines={2}
      >
        {subtitle}
      </Text>
    </View>
  );
}

interface HighlightRowProps {
  label: string;
  value: string;
  accent?: boolean;
  last?: boolean;
}

function HighlightRow({
  label,
  value,
  accent = false,
  last = false,
}: HighlightRowProps) {
  return (
    <View style={[styles.highlightRow, !last && styles.highlightRowBorder]}>
      <Text style={styles.highlightLabel}>{label}</Text>
      <Text
        style={[
          styles.highlightValue,
          accent && styles.highlightValueAccent,
        ]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

export default function ReportScreen() {
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';
  const params = useLocalSearchParams<{ year?: string; month?: string }>();
  const paramYear = typeof params.year === 'string' ? params.year : undefined;
  const paramMonth = typeof params.month === 'string' ? params.month : undefined;

  const [period, setPeriod] = useState<SelectedPeriod>(() =>
    parsePeriodParams(paramYear, paramMonth)
  );
  const periodKey = `${period.year}-${period.month}`;

  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [monthSheetVisible, setMonthSheetVisible] = useState(false);

  const loadedKeyRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  const markLoaded = useCallback((key: string | null) => {
    loadedKeyRef.current = key;
    setLoadedKey(key);
  }, []);

  const loadReport = useCallback(
    async (variant: 'focus' | 'pull') => {
      if (!authenticated) {
        return;
      }

      const requestId = ++requestIdRef.current;
      const targetKey = `${period.year}-${period.month}`;
      const showingTarget = loadedKeyRef.current === targetKey;

      if (variant === 'pull') {
        setRefreshing(true);
      }

      setLoadError(null);
      setGenerateError(null);

      if (!showingTarget) {
        markLoaded(null);
        setReport(null);
        setNotFound(false);
      }

      try {
        const data = await reportsApi.get(
          authedRequest,
          period.year,
          period.month
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        markLoaded(targetKey);
        setReport(data);
        setNotFound(false);
        setLoadError(null);
      } catch (error) {
        if (requestId !== requestIdRef.current) {
          return;
        }

        const isNotFound = error instanceof ApiError && error.status === 404;

        if (isNotFound) {
          markLoaded(targetKey);
          setReport(null);
          setNotFound(true);
          setLoadError(null);
        } else {
          setLoadError(getApiErrorMessage(error));

          if (!showingTarget) {
            markLoaded(targetKey);
            setReport(null);
            setNotFound(false);
          }
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [authenticated, authedRequest, markLoaded, period.month, period.year]
  );

  useFocusEffect(
    useCallback(() => {
      if (!authenticated) {
        return;
      }

      void loadReport('focus');
    }, [authenticated, loadReport])
  );

  const handleRefresh = useCallback(() => {
    void loadReport('pull');
  }, [loadReport]);

  const handleRetry = useCallback(() => {
    void loadReport('focus');
  }, [loadReport]);

  const monthOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = [];
    let cursor = getCurrentPeriod();

    for (let index = 0; index < 12; index += 1) {
      options.push({
        label: formatMonthYear(cursor.year, cursor.month),
        value: `${cursor.year}-${cursor.month}`,
      });
      cursor = getPreviousMonth(cursor.year, cursor.month);
    }

    if (!options.some((option) => option.value === periodKey)) {
      options.unshift({
        label: formatMonthYear(period.year, period.month),
        value: periodKey,
      });
    }

    return options;
  }, [period.month, period.year, periodKey]);

  const handleSelectMonth = useCallback((value: string) => {
    const [yearPart, monthPart] = value.split('-');
    const year = Number(yearPart);
    const month = Number(monthPart);

    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
      return;
    }

    setPeriod((current) =>
      current.year === year && current.month === month
        ? current
        : { year, month }
    );
  }, []);

  const handleGenerate = useCallback(async () => {
    if (generating) {
      return;
    }

    const targetYear = period.year;
    const targetMonth = period.month;
    const targetKey = `${targetYear}-${targetMonth}`;

    setGenerating(true);
    setGenerateError(null);

    try {
      const response = await reportsApi.generate(
        authedRequest,
        targetYear,
        targetMonth
      );

      markLoaded(targetKey);
      setReport(response.report);
      setNotFound(false);
      setLoadError(null);
    } catch (error) {
      setGenerateError(getApiErrorMessage(error));
    } finally {
      setGenerating(false);
    }
  }, [authedRequest, generating, markLoaded, period.month, period.year]);

  const periodLoaded = loadedKey === periodKey;
  const reportForPeriod =
    report && report.year === period.year && report.month === period.month
      ? report
      : null;

  const handleExportPdf = useCallback(async () => {
    if (!reportForPeriod || exporting) {
      return;
    }

    setExporting(true);
    setGenerateError(null);

    try {
      const html = buildReportHtml(reportForPeriod);
      const { uri } = await Print.printToFileAsync({ html });
      const sharingAvailable = await Sharing.isAvailableAsync();

      if (!sharingAvailable) {
        setGenerateError(
          'The PDF was created on this device, but sharing is not available here.'
        );
        return;
      }

      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Export monthly report',
        UTI: 'com.adobe.pdf',
      });
    } catch (error) {
      setGenerateError(getApiErrorMessage(error));
    } finally {
      setExporting(false);
    }
  }, [exporting, reportForPeriod]);

  const showNotFound = periodLoaded && notFound && !reportForPeriod;
  const showLoadError = periodLoaded && Boolean(loadError);
  const showGenerateError = periodLoaded && Boolean(generateError);
  const showLoading = !reportForPeriod && !showNotFound && !showLoadError;

  const periodLabel = formatMonthYear(period.year, period.month);
  const pillLabel = formatPeriodShort(period);
  const previousPeriod = getPreviousMonth(period.year, period.month);

  const currency = reportForPeriod?.metrics?.currency ?? '';
  const breakdown = reportForPeriod?.metrics?.category_breakdown ?? [];
  const topCategory = breakdown[0] ?? null;
  const totalSpending = toNumber(reportForPeriod?.total_spending);
  const percentageChange =
    reportForPeriod?.percentage_change !== null &&
    reportForPeriod?.percentage_change !== undefined
      ? toNumber(reportForPeriod.percentage_change)
      : null;
  const previousSpending = reportForPeriod?.previous_month_spending;
  const hasPreviousMonth =
    percentageChange !== null &&
    previousSpending !== null &&
    previousSpending !== undefined;

  const totalSubtitle = hasPreviousMonth
    ? `${formatPercentage(percentageChange)} vs ${getMonthShort(
        previousPeriod.month
      )}`
    : 'No previous month data';

  const topCategoryName = topCategory
    ? topCategory.category_name
    : 'No spending yet';
  const topCategorySubtitle = topCategory
    ? `${formatMoney(topCategory.amount, currency, {
        compactWhole: true,
      })}${
        totalSpending > 0
          ? ` (${Math.round((toNumber(topCategory.amount) / totalSpending) * 100)}%)`
          : ''
      }`
    : 'No categorized receipts';

  const previousReceiptCount =
    reportForPeriod?.metrics?.previous_month_receipt_count ?? 0;
  const receiptsSubtitle = `vs ${previousReceiptCount} in ${getMonthShort(
    previousPeriod.month
  )}`;

  const elapsedDays = reportForPeriod?.metrics?.calendar_days_elapsed ?? 0;
  const dailySubtitle =
    elapsedDays > 0
      ? `over ${elapsedDays} ${elapsedDays === 1 ? 'day' : 'days'}`
      : 'No spending yet';

  const selectorDisabled = generating || exporting;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Monthly Report"
        fallbackHref="/insights"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Change month, currently ${periodLabel}`}
            accessibilityState={{ disabled: selectorDisabled }}
            disabled={selectorDisabled}
            onPress={() => setMonthSheetVisible(true)}
            style={({ pressed }) => [
              styles.periodPill,
              pressed && !selectorDisabled && styles.pressed,
              selectorDisabled && styles.periodPillDisabled,
            ]}
          >
            <Text style={styles.periodPillText}>{pillLabel}</Text>
            <Ionicons
              name="chevron-down"
              size={12}
              color={colors.deepNavy}
            />
          </Pressable>
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.deepNavy]}
            tintColor={colors.deepNavy}
          />
        }
      >
        {showLoadError ? (
          <View style={styles.errorBlock}>
            <ErrorBanner variant="error" message={loadError ?? ''} />
            {!reportForPeriod && !showNotFound ? (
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
        ) : null}

        {showLoading ? <LoadingState message="Loading monthly report…" /> : null}

        {showNotFound ? (
          <View style={styles.panel}>
            <View style={styles.panelIcon}>
              <Ionicons
                name="document-text-outline"
                size={26}
                color={colors.deepNavy}
              />
            </View>
            <Text style={styles.panelTitle}>No report for {periodLabel}</Text>
            <Text style={styles.panelMessage}>
              Generate this month&apos;s report to see your verified spending
              totals, category breakdown, highlights, and an AI summary from
              receipts saved in SpendLens AI.
            </Text>
            {showGenerateError ? (
              <View style={styles.panelBanner}>
                <ErrorBanner variant="error" message={generateError ?? ''} />
              </View>
            ) : null}
            <View style={styles.panelAction}>
              <PrimaryButton
                label="Generate Report"
                onPress={() => {
                  void handleGenerate();
                }}
                loading={generating}
                disabled={generating}
              />
            </View>
          </View>
        ) : null}

        {reportForPeriod ? (
          <>
            {showGenerateError ? (
              <ErrorBanner variant="error" message={generateError ?? ''} />
            ) : null}

            <View style={styles.metricsRow}>
              <MetricCard
                variant="navy"
                label="Total Spending"
                value={formatMoney(reportForPeriod.total_spending, currency, {
                  compactWhole: true,
                })}
                subtitle={totalSubtitle}
              />
              <MetricCard
                label="Top Category"
                value={topCategoryName}
                subtitle={topCategorySubtitle}
                valueLines={2}
              />
            </View>

            <View style={styles.metricsRow}>
              <MetricCard
                label="Receipts Scanned"
                value={String(reportForPeriod.transaction_count)}
                subtitle={receiptsSubtitle}
              />
              <MetricCard
                label="Daily Average"
                value={formatMoney(reportForPeriod.daily_average, currency, {
                  compactWhole: true,
                })}
                subtitle={dailySubtitle}
              />
            </View>

            <View style={styles.aiCard}>
              <View style={styles.aiHeader}>
                <View style={styles.aiBadge}>
                  <Ionicons
                    name="sparkles"
                    size={16}
                    color={colors.textPrimary}
                  />
                </View>
                <Text style={styles.aiTitle}>AI Monthly Summary</Text>
              </View>
              <Text style={styles.aiBody}>
                {reportForPeriod.ai_summary?.trim()
                  ? reportForPeriod.ai_summary.trim()
                  : 'An AI summary is not included with this report yet. Regenerate the report to try again.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: generating, busy: generating }}
                disabled={generating}
                onPress={() => {
                  void handleGenerate();
                }}
                style={({ pressed }) => [
                  styles.aiAction,
                  pressed && !generating && styles.pressed,
                  generating && styles.aiActionDisabled,
                ]}
              >
                <Text style={styles.aiActionLabel}>
                  {generating ? 'Regenerating…' : 'Regenerate report'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.highlightsCard}>
              <Text style={styles.highlightsTitle}>Report Highlights</Text>
              <HighlightRow
                label="Receipts scanned"
                value={`${reportForPeriod.transaction_count} ${
                  reportForPeriod.transaction_count === 1
                    ? 'receipt'
                    : 'receipts'
                }`}
              />
              <HighlightRow
                label="Biggest single purchase"
                value={formatMoney(reportForPeriod.biggest_expense, currency)}
              />
              <HighlightRow
                label="Daily average spend"
                value={formatMoney(reportForPeriod.daily_average, currency)}
                accent
                last
              />
            </View>
          </>
        ) : null}
      </ScrollView>

      {reportForPeriod ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 14) },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Export monthly report as PDF"
            accessibilityState={{ disabled: exporting, busy: exporting }}
            disabled={exporting}
            onPress={() => {
              void handleExportPdf();
            }}
            style={({ pressed }) => [
              styles.exportButton,
              pressed && !exporting && styles.exportButtonPressed,
              exporting && styles.exportButtonDisabled,
            ]}
          >
            {exporting ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons
                name="document-text-outline"
                size={20}
                color={colors.white}
              />
            )}
            <Text style={styles.exportLabel}>
              {exporting ? 'Preparing PDF…' : 'Export PDF'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <SelectSheet
        visible={monthSheetVisible}
        title="Select month"
        options={monthOptions}
        selectedValue={periodKey}
        onSelect={handleSelectMonth}
        onClose={() => setMonthSheetVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  periodPillDisabled: {
    opacity: 0.6,
  },
  periodPillText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.deepNavy,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 12,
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
  panel: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 28,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  panelIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  panelTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.deepNavy,
    textAlign: 'center',
  },
  panelMessage: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  panelBanner: {
    alignSelf: 'stretch',
  },
  panelAction: {
    alignSelf: 'stretch',
    marginTop: 6,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  metricCard: {
    flex: 1,
    minHeight: 108,
    borderRadius: radius.lg,
    padding: 16,
    gap: 3,
  },
  metricCardNavy: {
    backgroundColor: colors.deepNavy,
  },
  metricCardLight: {
    backgroundColor: colors.softBlueGrey,
  },
  metricLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
  },
  metricLabelNavy: {
    color: colors.primaryContainer,
  },
  metricLabelLight: {
    color: colors.textSecondary,
  },
  metricValue: {
    fontFamily: fonts.heading,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  metricValueNavy: {
    color: colors.white,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
  },
  metricValueLight: {
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.15,
  },
  metricSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    fontVariant: ['tabular-nums'],
  },
  metricSubtitleNavy: {
    color: colors.secondaryContainer,
  },
  metricSubtitleLight: {
    color: colors.textSecondary,
  },
  aiCard: {
    borderRadius: radius.lg,
    backgroundColor: colors.secondaryContainer,
    padding: 16,
    gap: 8,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.onSecondaryContainer,
  },
  aiBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSecondaryContainer,
  },
  aiAction: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.warmGold,
  },
  aiActionDisabled: {
    opacity: 0.6,
  },
  aiActionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  highlightsCard: {
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
    padding: 16,
    gap: 2,
  },
  highlightsTitle: {
    fontFamily: fonts.heading,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 7,
  },
  highlightRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  highlightLabel: {
    flexShrink: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  highlightValue: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.textPrimary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  highlightValueAccent: {
    color: colors.deepNavy,
  },
  footer: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    backgroundColor: colors.deepNavy,
    shadowColor: colors.deepNavy,
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  exportButtonPressed: {
    backgroundColor: colors.deepNavyPressed,
  },
  exportButtonDisabled: {
    opacity: 0.6,
  },
  exportLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
});
