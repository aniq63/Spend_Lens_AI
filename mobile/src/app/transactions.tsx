import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { TextInput } from '@/components/AppTextInput';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';

import { AppTabBar } from '@/components/AppTabBar';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LoadingState } from '@/components/LoadingState';
import {
  SelectSheet,
  type SelectOption,
} from '@/components/SelectSheet';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { analyticsApi } from '@/services/analytics';
import { cacheKeys } from '@/services/cacheKeys';
import { dashboardApi } from '@/services/dashboard';
import { preferencesApi } from '@/services/preferences';
import { buildTransactionsQuery, transactionsApi } from '@/services/transactions';
import { getApiErrorMessage } from '@/services/api';
import type {
  TransactionListItem,
  TransactionSort,
} from '@/types/transaction';
import { useAppFontScale } from '@/utils/accessibility';
import { getCategoryIcon, getMerchantIcon } from '@/utils/categories';
import {
  daysAgoIso,
  formatMoney,
  formatPeriodShort,
  formatReceiptGroupLabel,
  getCurrentPeriod,
  getPreviousMonth,
  monthDateRange,
  toNumber,
  todayIso,
} from '@/utils/format';

const PAGE_SIZE = 20;

type DatePreset = 'this_month' | 'last_month' | 'last_7_days';
type SheetKey = 'date' | 'category' | 'merchant' | 'sort';

interface Filters {
  search?: string;
  start_date?: string;
  end_date?: string;
  category_id?: string;
  merchant_id?: string;
  min_amount?: number;
  max_amount?: number;
  sort_by: TransactionSort;
}

interface TransactionGroup {
  date: string;
  label: string;
  items: TransactionListItem[];
  summary: string;
}

const SORT_OPTIONS: SelectOption[] = [
  { label: 'Newest first', value: 'newest', icon: 'arrow-down-outline' },
  { label: 'Oldest first', value: 'oldest', icon: 'arrow-up-outline' },
  { label: 'Highest amount', value: 'highest', icon: 'trending-up-outline' },
  { label: 'Lowest amount', value: 'lowest', icon: 'trending-down-outline' },
];

const SORT_SHORT_LABELS: Record<TransactionSort, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  highest: 'Highest',
  lowest: 'Lowest',
};

const DATE_OPTIONS: SelectOption[] = [
  { label: 'This month', value: 'this_month', icon: 'calendar-outline' },
  { label: 'Last month', value: 'last_month', icon: 'calendar-outline' },
  { label: 'Last 7 days', value: 'last_7_days', icon: 'time-outline' },
];

function getDateRange(preset: DatePreset): {
  start_date: string;
  end_date: string;
} {
  const now = new Date();

  if (preset === 'this_month') {
    const period = getCurrentPeriod(now);
    return monthDateRange(period.year, period.month);
  }

  if (preset === 'last_month') {
    const current = getCurrentPeriod(now);
    const previous = getPreviousMonth(current.year, current.month);
    return monthDateRange(previous.year, previous.month);
  }

  return {
    start_date: daysAgoIso(6, now),
    end_date: todayIso(),
  };
}

function sourceLabel(source: string): string {
  const normalized = source.toLowerCase();

  if (normalized === 'ocr') {
    return 'Receipt scanned';
  }

  if (normalized === 'manual') {
    return 'Added manually';
  }

  return source;
}

function groupTransactions(
  items: TransactionListItem[],
  now: Date
): TransactionGroup[] {
  const groups: TransactionGroup[] = [];
  const indexByDate = new Map<string, number>();

  for (const item of items) {
    let index = indexByDate.get(item.receipt_date);

    if (index === undefined) {
      index = groups.length;
      indexByDate.set(item.receipt_date, index);
      groups.push({
        date: item.receipt_date,
        label: formatReceiptGroupLabel(item.receipt_date, now),
        items: [],
        summary: '',
      });
    }

    groups[index].items.push(item);
  }

  return groups.map((group) => {
    const currencies = new Set(group.items.map((item) => item.currency_code));

    if (currencies.size === 1) {
      const currency = group.items[0].currency_code;
      const sum = group.items.reduce(
        (accumulator, item) => accumulator + toNumber(item.total),
        0
      );
      return {
        ...group,
        summary: formatMoney(sum, currency, { compactWhole: true }),
      };
    }

    return {
      ...group,
      summary: `${group.items.length} receipts`,
    };
  });
}

function buildAmountLabel(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) {
    return `${min}–${max}`;
  }

  if (min !== undefined) {
    return `≥ ${min}`;
  }

  if (max !== undefined) {
    return `≤ ${max}`;
  }

  return 'Amount';
}

export default function TransactionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const fontScale = useAppFontScale();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';
  const period = useMemo(() => getCurrentPeriod(), []);
  const now = useMemo(() => new Date(), []);

  const [searchInput, setSearchInput] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset | null>(null);
  const [filters, setFilters] = useState<Filters>({ sort_by: 'newest' });
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [amountVisible, setAmountVisible] = useState(false);
  const [minInput, setMinInput] = useState('');
  const [maxInput, setMaxInput] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);

  const [items, setItems] = useState<TransactionListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const lastQueryKeyRef = useRef<string | null>(null);

  const dashboardResource = useCachedResource(
    cacheKeys.dashboard,
    authenticated ? () => dashboardApi.getDashboard(authedRequest) : null,
    { enabled: authenticated }
  );

  const categoriesResource = useCachedResource(
    cacheKeys.categories,
    authenticated ? () => preferencesApi.getCategories(authedRequest) : null,
    { enabled: authenticated }
  );

  const merchantsResource = useCachedResource(
    cacheKeys.analytics(period.year, period.month, undefined, 20),
    authenticated
      ? () =>
          analyticsApi.getAnalytics(authedRequest, {
            year: period.year,
            month: period.month,
            merchant_limit: 20,
          })
      : null,
    { enabled: authenticated }
  );

  useEffect(() => {
    const handle = setTimeout(() => {
      const trimmed = searchInput.trim();
      setFilters((previous) =>
        previous.search === (trimmed || undefined)
          ? previous
          : { ...previous, search: trimmed || undefined }
      );
    }, 350);

    return () => clearTimeout(handle);
  }, [searchInput]);

  const queryKey = useMemo(
    () =>
      buildTransactionsQuery({
        ...filters,
        page: 1,
        page_size: PAGE_SIZE,
      }),
    [filters]
  );

  const loadFirstPage = useCallback(
    async (mode: 'focus' | 'refresh' = 'focus'): Promise<void> => {
      const requestId = ++requestIdRef.current;
      const filtersChanged = lastQueryKeyRef.current !== queryKey;

      if (filtersChanged) {
        setItems([]);
        setLoading(true);
      }

      setError(null);

      try {
        const response = await transactionsApi.list(authedRequest, {
          ...filters,
          page: 1,
          page_size: PAGE_SIZE,
        });

        if (requestId !== requestIdRef.current) {
          return;
        }

        lastQueryKeyRef.current = queryKey;
        setItems(response.items);
        setTotal(response.total);
        setPage(response.page);
        setTotalPages(response.total_pages);
      } catch (loadError) {
        if (requestId !== requestIdRef.current) {
          return;
        }

        setError(getApiErrorMessage(loadError));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);

          if (mode === 'refresh') {
            setLoadingMore(false);
          }
        }
      }
    },
    [authedRequest, filters, queryKey]
  );

  useFocusEffect(
    useCallback(() => {
      if (!authenticated) {
        return undefined;
      }

      void loadFirstPage('focus');

      return () => {
        requestIdRef.current += 1;
      };
    }, [authenticated, loadFirstPage])
  );

  const handleRefresh = useCallback(() => {
    if (loading) {
      return;
    }

    setRefreshing(true);
    void loadFirstPage('refresh');
  }, [loadFirstPage, loading]);

  const handleLoadMore = useCallback(async () => {
    if (
      loading ||
      refreshing ||
      loadingMore ||
      page >= totalPages ||
      items.length === 0
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);

    try {
      const response = await transactionsApi.list(authedRequest, {
        ...filters,
        page: nextPage,
        page_size: PAGE_SIZE,
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        const appended = response.items.filter((item) => !seen.has(item.id));
        return [...previous, ...appended];
      });
      setPage(response.page);
      setTotal(response.total);
      setTotalPages(response.total_pages);
    } catch (loadError) {
      if (requestId === requestIdRef.current) {
        setError(getApiErrorMessage(loadError));
      }
    } finally {
      setLoadingMore(false);
    }
  }, [
    authedRequest,
    filters,
    items.length,
    loading,
    loadingMore,
    page,
    refreshing,
    totalPages,
  ]);

  const groups = useMemo(
    () => groupTransactions(items, now),
    [items, now]
  );

  const categoryOptions = useMemo<SelectOption[]>(() => {
    const all = categoriesResource.data ?? [];
    const selected = all.filter((category) => category.is_selected);
    const available = selected.length > 0 ? selected : all;

    return available.map((category) => ({
      label: category.name,
      value: category.id,
    }));
  }, [categoriesResource.data]);

  const merchantOptions = useMemo<SelectOption[]>(() => {
    const merchants = merchantsResource.data?.top_merchants ?? [];

    return merchants.map((merchant) => ({
      label: merchant.merchant_name,
      value: merchant.merchant_id,
      subtitle: `${merchant.visits} ${
        merchant.visits === 1 ? 'visit' : 'visits'
      } this month`,
    }));
  }, [merchantsResource.data]);

  const selectedCategoryName = useMemo(() => {
    if (!filters.category_id) {
      return null;
    }

    return (
      categoryOptions.find((option) => option.value === filters.category_id)
        ?.label ?? null
    );
  }, [categoryOptions, filters.category_id]);

  const selectedMerchantName = useMemo(() => {
    if (!filters.merchant_id) {
      return null;
    }

    return (
      merchantOptions.find((option) => option.value === filters.merchant_id)
        ?.label ?? null
    );
  }, [filters.merchant_id, merchantOptions]);

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(filters.start_date) ||
    Boolean(filters.category_id) ||
    Boolean(filters.merchant_id) ||
    filters.min_amount !== undefined ||
    filters.max_amount !== undefined;

  const clearAllFilters = useCallback(() => {
    setSearchInput('');
    setDatePreset(null);
    setFilters({ sort_by: 'newest' });
    setMinInput('');
    setMaxInput('');
    setAmountError(null);
  }, []);

  const handleDateSelect = useCallback((value: string) => {
    if (!value) {
      setDatePreset(null);
      setFilters((previous) => ({
        ...previous,
        start_date: undefined,
        end_date: undefined,
      }));
      return;
    }

    const preset = value as DatePreset;
    const range = getDateRange(preset);
    setDatePreset(preset);
    setFilters((previous) => ({
      ...previous,
      start_date: range.start_date,
      end_date: range.end_date,
    }));
  }, []);

  const handleCategorySelect = useCallback((value: string) => {
    setFilters((previous) => ({
      ...previous,
      category_id: value || undefined,
    }));
  }, []);

  const handleMerchantSelect = useCallback((value: string) => {
    setFilters((previous) => ({
      ...previous,
      merchant_id: value || undefined,
    }));
  }, []);

  const handleSortSelect = useCallback((value: string) => {
    setFilters((previous) => ({
      ...previous,
      sort_by: value as TransactionSort,
    }));
  }, []);

  const openAmountSheet = useCallback(() => {
    setMinInput(
      filters.min_amount !== undefined ? String(filters.min_amount) : ''
    );
    setMaxInput(
      filters.max_amount !== undefined ? String(filters.max_amount) : ''
    );
    setAmountError(null);
    setAmountVisible(true);
  }, [filters.max_amount, filters.min_amount]);

  const applyAmountFilter = useCallback(() => {
    const trimmedMin = minInput.trim();
    const trimmedMax = maxInput.trim();
    const minValue = trimmedMin === '' ? undefined : Number(trimmedMin);
    const maxValue = trimmedMax === '' ? undefined : Number(trimmedMax);

    if (
      minValue !== undefined &&
      (!Number.isFinite(minValue) || minValue < 0)
    ) {
      setAmountError('Enter a valid minimum amount.');
      return;
    }

    if (
      maxValue !== undefined &&
      (!Number.isFinite(maxValue) || maxValue < 0)
    ) {
      setAmountError('Enter a valid maximum amount.');
      return;
    }

    if (
      minValue !== undefined &&
      maxValue !== undefined &&
      minValue > maxValue
    ) {
      setAmountError('Minimum amount cannot exceed maximum amount.');
      return;
    }

    setFilters((previous) => ({
      ...previous,
      min_amount: minValue,
      max_amount: maxValue,
    }));
    setAmountError(null);
    setAmountVisible(false);
  }, [maxInput, minInput]);

  const clearAmountFilter = useCallback(() => {
    setMinInput('');
    setMaxInput('');
    setAmountError(null);
    setFilters((previous) => ({
      ...previous,
      min_amount: undefined,
      max_amount: undefined,
    }));
    setAmountVisible(false);
  }, []);

  const activeOptions =
    sheet === 'date'
      ? DATE_OPTIONS
      : sheet === 'category'
        ? categoryOptions
        : sheet === 'merchant'
          ? merchantOptions
          : SORT_OPTIONS;

  const activeTitle =
    sheet === 'date'
      ? 'Filter by date'
      : sheet === 'category'
        ? 'Filter by category'
        : sheet === 'merchant'
          ? 'Filter by merchant'
          : 'Sort transactions';

  const activeSelectedValue =
    sheet === 'date'
      ? datePreset ?? ''
      : sheet === 'category'
        ? filters.category_id ?? ''
        : sheet === 'merchant'
          ? filters.merchant_id ?? ''
          : filters.sort_by;

  const activeEmptyMessage =
    sheet === 'merchant'
      ? merchantsResource.error
        ? merchantsResource.error
        : 'No merchants found for this month yet.'
      : sheet === 'category'
        ? 'No categories available.'
        : 'No options available.';

  const handleSheetSelect = (value: string) => {
    if (sheet === 'date') {
      handleDateSelect(value);
    } else if (sheet === 'category') {
      handleCategorySelect(value);
    } else if (sheet === 'merchant') {
      handleMerchantSelect(value);
    } else if (sheet === 'sort') {
      handleSortSelect(value);
    }
  };

  const dashboard = dashboardResource.data;
  const currency = dashboard?.spending.currency_code ?? 'USD';
  const dateChipLabel = datePreset
    ? DATE_OPTIONS.find((option) => option.value === datePreset)?.label ?? 'Date'
    : 'Date';
  const categoryChipLabel = selectedCategoryName ?? 'Category';
  const merchantChipLabel = selectedMerchantName ?? 'Merchant';
  const amountChipLabel = buildAmountLabel(
    filters.min_amount,
    filters.max_amount
  );
  const sortChipLabel =
    filters.sort_by === 'newest'
      ? 'Sort'
      : `Sort: ${SORT_SHORT_LABELS[filters.sort_by]}`;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Transactions</Text>
        {dashboard ? (
          <Text style={styles.headerSummary} numberOfLines={1}>
            {formatPeriodShort(period)} •{' '}
            {formatMoney(dashboard.spending.current_month, currency, {
              compactWhole: true,
            })}
          </Text>
        ) : null}
      </View>

      <View style={styles.controls}>
        <View style={styles.searchBox}>
          <Ionicons
            name="search-outline"
            size={20}
            color={colors.outlineStrong}
          />
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search merchant or item..."
            placeholderTextColor={colors.outlineStrong}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search transactions"
          />
          {searchInput.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setSearchInput('')}
              hitSlop={8}
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.outlineStrong}
              />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Date filter: ${dateChipLabel}`}
            accessibilityState={{ selected: Boolean(datePreset) }}
            onPress={() => setSheet('date')}
            style={({ pressed }) => [
              styles.chip,
              datePreset && styles.chipSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[styles.chipText, datePreset && styles.chipTextSelected]}
              numberOfLines={1}
            >
              {dateChipLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={datePreset ? colors.white : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Category filter: ${categoryChipLabel}`}
            accessibilityState={{ selected: Boolean(filters.category_id) }}
            onPress={() => setSheet('category')}
            style={({ pressed }) => [
              styles.chip,
              filters.category_id && styles.chipSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                filters.category_id && styles.chipTextSelected,
              ]}
              numberOfLines={1}
            >
              {categoryChipLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={
                filters.category_id ? colors.white : colors.textSecondary
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Merchant filter: ${merchantChipLabel}`}
            accessibilityState={{ selected: Boolean(filters.merchant_id) }}
            onPress={() => setSheet('merchant')}
            style={({ pressed }) => [
              styles.chip,
              filters.merchant_id && styles.chipSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                filters.merchant_id && styles.chipTextSelected,
              ]}
              numberOfLines={1}
            >
              {merchantChipLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={
                filters.merchant_id ? colors.white : colors.textSecondary
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Amount filter: ${amountChipLabel}`}
            accessibilityState={{
              selected:
                filters.min_amount !== undefined ||
                filters.max_amount !== undefined,
            }}
            onPress={openAmountSheet}
            style={({ pressed }) => [
              styles.chip,
              (filters.min_amount !== undefined ||
                filters.max_amount !== undefined) &&
                styles.chipSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                (filters.min_amount !== undefined ||
                  filters.max_amount !== undefined) &&
                  styles.chipTextSelected,
              ]}
              numberOfLines={1}
            >
              {amountChipLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={
                filters.min_amount !== undefined ||
                filters.max_amount !== undefined
                  ? colors.white
                  : colors.textSecondary
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sort: ${SORT_SHORT_LABELS[filters.sort_by]}`}
            accessibilityState={{ selected: filters.sort_by !== 'newest' }}
            onPress={() => setSheet('sort')}
            style={({ pressed }) => [
              styles.chip,
              filters.sort_by !== 'newest' && styles.chipSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                filters.sort_by !== 'newest' && styles.chipTextSelected,
              ]}
              numberOfLines={1}
            >
              {sortChipLabel}
            </Text>
            <Ionicons
              name="swap-vertical-outline"
              size={14}
              color={
                filters.sort_by !== 'newest'
                  ? colors.white
                  : colors.textSecondary
              }
            />
          </Pressable>
        </ScrollView>

        {error ? (
          <View style={styles.errorBlock}>
            <ErrorBanner variant="error" message={error} />
          </View>
        ) : null}
      </View>

      <FlatList
        data={groups}
        keyExtractor={(item) => item.date}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.deepNavy]}
            tintColor={colors.deepNavy}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          void handleLoadMore();
        }}
        renderItem={({ item: group }) => (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Text style={styles.groupLabel}>{group.label}</Text>
              <Text style={styles.groupTotal}>{group.summary}</Text>
            </View>

            {group.items.map((transaction) => (
              <Pressable
                key={transaction.id}
                accessibilityRole="button"
                accessibilityLabel={`Open receipt from ${
                  transaction.merchant_name ?? 'unknown merchant'
                }`}
                onPress={() =>
                  router.push({
                    pathname: '/transaction/[id]',
                    params: { id: transaction.id },
                  })
                }
                style={({ pressed }) => [
                  styles.row,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.rowLeft}>
                  <View style={styles.rowIcon}>
                    <Ionicons
                      name={
                        transaction.category_name
                          ? getCategoryIcon(transaction.category_name)
                          : getMerchantIcon(transaction.merchant_name)
                      }
                      size={20}
                      color={colors.deepNavy}
                    />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowMerchant} numberOfLines={1}>
                      {transaction.merchant_name ??
                        transaction.description ??
                        'Unknown merchant'}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {transaction.category_name ?? 'Uncategorized'} •{' '}
                      {sourceLabel(transaction.source)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.rowAmount} numberOfLines={1}>
                  {formatMoney(transaction.total, transaction.currency_code, {
                    negative: true,
                  })}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingState message="Loading your transactions…" />
          ) : error ? (
            <View style={styles.emptyRetryBox}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setError(null);
                  setLoading(true);
                  void loadFirstPage('focus');
                }}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.retryLabel}>Retry</Text>
              </Pressable>
            </View>
          ) : hasActiveFilters ? (
            <EmptyState
              icon="search-outline"
              title="No matching receipts"
              message="Try changing your search or clearing a filter."
              actionLabel="Clear filters"
              onAction={clearAllFilters}
            />
          ) : (
            <EmptyState
              icon="receipt-outline"
              title="No receipts yet"
              message="Scan a receipt or add an expense to start tracking your spending."
              actionLabel="Add expense"
              onAction={() => router.push('/add-expense')}
            />
          )
        }
        ListFooterComponent={
          items.length > 0 ? (
            <View style={styles.footer}>
              {loadingMore ? (
                <View style={styles.footerRow}>
                  <ActivityIndicator size="small" color={colors.deepNavy} />
                  <Text style={styles.footerText}>Loading more…</Text>
                </View>
              ) : page < totalPages ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void handleLoadMore();
                  }}
                  style={({ pressed }) => [
                    styles.loadMoreButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.loadMoreLabel}>Load more</Text>
                </Pressable>
              ) : (
                <Text style={styles.footerText}>
                  Showing {items.length} of {total}{' '}
                  {total === 1 ? 'receipt' : 'receipts'}
                </Text>
              )}
            </View>
          ) : undefined
        }
      />

      <SelectSheet
        visible={sheet !== null}
        title={activeTitle}
        options={activeOptions}
        selectedValue={activeSelectedValue}
        onSelect={handleSheetSelect}
        onClose={() => setSheet(null)}
        allowClear={sheet !== 'sort'}
        clearLabel={
          sheet === 'date'
            ? 'All dates'
            : sheet === 'category'
              ? 'All categories'
              : 'All merchants'
        }
        emptyMessage={activeEmptyMessage}
      />

      <Modal
        visible={amountVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setAmountVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityLabel="Close amount filter"
            style={styles.backdrop}
            onPress={() => setAmountVisible(false)}
          />
          <View
            style={[
              styles.amountSheet,
              {
                maxHeight: Math.round(height * 0.9),
                paddingBottom:
                  Math.max(insets.bottom, 24) +
                  Math.round((fontScale - 1) * 24),
              },
            ]}
          >
            <View style={styles.amountHandle} />
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.amountSheetContent}
            >
            <View style={styles.amountHeader}>
              <Text style={styles.amountTitle}>Filter by amount</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close amount filter"
                onPress={() => setAmountVisible(false)}
                hitSlop={12}
              >
                <Ionicons name="close" size={26} color={colors.deepNavy} />
              </Pressable>
            </View>

            <View style={styles.amountInputs}>
              <View style={styles.amountField}>
                <Text style={styles.amountFieldLabel}>Minimum</Text>
                <TextInput
                  value={minInput}
                  onChangeText={(value) => {
                    setMinInput(value);
                    setAmountError(null);
                  }}
                  placeholder="0.00"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={styles.amountInput}
                  accessibilityLabel="Minimum amount"
                />
              </View>
              <View style={styles.amountField}>
                <Text style={styles.amountFieldLabel}>Maximum</Text>
                <TextInput
                  value={maxInput}
                  onChangeText={(value) => {
                    setMaxInput(value);
                    setAmountError(null);
                  }}
                  placeholder="No limit"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={styles.amountInput}
                  accessibilityLabel="Maximum amount"
                />
              </View>
            </View>

            {amountError ? (
              <Text style={styles.amountError}>{amountError}</Text>
            ) : null}

            <View style={styles.amountActions}>
              <Pressable
                accessibilityRole="button"
                onPress={clearAmountFilter}
                style={({ pressed }) => [
                  styles.amountClearButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.amountClearLabel}>Clear</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={applyAmountFilter}
                style={({ pressed }) => [
                  styles.amountApplyButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.amountApplyLabel}>Apply</Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <AppTabBar active="transactions" />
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
    paddingBottom: 10,
  },
  headerTitle: {
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
    color: colors.deepNavy,
  },
  headerSummary: {
    flexShrink: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  controls: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.softBlueGrey,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 2,
    paddingRight: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
    maxWidth: 190,
  },
  chipSelected: {
    backgroundColor: colors.deepNavy,
  },
  chipText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  chipTextSelected: {
    color: colors.white,
  },
  errorBlock: {
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
    flexGrow: 1,
  },
  group: {
    gap: 8,
    marginBottom: 20,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  groupLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  groupTotal: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowMerchant: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  rowMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  rowAmount: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  emptyRetryBox: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  retryButton: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  retryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  loadMoreButton: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  loadMoreLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  amountSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  amountSheetContent: {
    paddingTop: 2,
    paddingBottom: 4,
    gap: 16,
  },
  amountHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outline,
    alignSelf: 'center',
    marginBottom: 12,
  },
  amountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  amountTitle: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 26,
    color: colors.deepNavy,
  },
  amountInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  amountField: {
    flex: 1,
    gap: 8,
  },
  amountFieldLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  amountInput: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.softBlueGrey,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  amountError: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.error,
  },
  amountActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 2,
  },
  amountClearButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.deepNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountClearLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.deepNavy,
  },
  amountApplyButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.deepNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountApplyLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
});
