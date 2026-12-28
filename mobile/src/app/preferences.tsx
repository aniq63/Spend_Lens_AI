import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { BrandHeader } from '@/components/BrandHeader';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { getApiErrorMessage } from '@/services/api';
import { preferencesApi } from '@/services/preferences';
import type { Category, Currency } from '@/types/preferences';

const DEFAULT_CATEGORY_NAMES = new Set([
  'food & groceries',
  'transport',
  'shopping',
  'bills & utilities',
  'other',
]);

const CATEGORY_ICON_MAP: Record<string, keyof typeof Ionicons.glyphMap> = {
  restaurant: 'restaurant-outline',
  food: 'restaurant-outline',
  groceries: 'cart-outline',
  grocery: 'cart-outline',
  directions_car: 'car-outline',
  car: 'car-outline',
  transport: 'car-outline',
  shopping_bag: 'bag-handle-outline',
  shopping: 'bag-handle-outline',
  receipt: 'receipt-outline',
  bills: 'receipt-outline',
  utilities: 'receipt-outline',
  medical_services: 'medkit-outline',
  healthcare: 'medkit-outline',
  health: 'medkit-outline',
  movie: 'film-outline',
  entertainment: 'film-outline',
  flight: 'airplane-outline',
  travel: 'airplane-outline',
  category: 'pricetag-outline',
  other: 'pricetag-outline',
  home: 'home-outline',
};

function getCategoryIcon(icon: string | null): keyof typeof Ionicons.glyphMap {
  if (!icon) {
    return 'pricetag-outline';
  }

  const normalized = icon.trim().toLowerCase().replace(/[\s-]+/g, '_');

  if (CATEGORY_ICON_MAP[normalized]) {
    return CATEGORY_ICON_MAP[normalized];
  }

  const firstWord = normalized.split('_')[0];

  if (firstWord && CATEGORY_ICON_MAP[firstWord]) {
    return CATEGORY_ICON_MAP[firstWord];
  }

  return 'pricetag-outline';
}

function chunkPairs<T>(items: T[]): T[][] {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += 2) {
    rows.push(items.slice(index, index + 2));
  }

  return rows;
}

export default function PreferencesScreen() {
  const router = useRouter();
  const { status, authedRequest } = useAuth();

  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState('USD');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequestIdRef = useRef(0);
  const savingRef = useRef(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/onboarding');
    }
  }, [router, status]);

  const loadPreferences = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;

    try {
      const results = await Promise.allSettled([
        preferencesApi.getCurrencies(authedRequest),
        preferencesApi.getCategories(authedRequest),
      ]);

      if (requestId !== loadRequestIdRef.current) {
        return;
      }

      const [currencyResult, categoryResult] = results;
      const errors: string[] = [];

      if (currencyResult.status === 'fulfilled') {
        const currencyList = currencyResult.value;
        setCurrencies(currencyList);
        setSelectedCurrency((current) =>
          currencyList.some((currency) => currency.code === current)
            ? current
            : currencyList[0]?.code ?? current
        );
      } else {
        errors.push(getApiErrorMessage(currencyResult.reason));
      }

      if (categoryResult.status === 'fulfilled') {
        const categoryList = categoryResult.value;
        setCategories(categoryList);

        const previouslySelected = categoryList.filter(
          (category) => category.is_selected
        );

        if (previouslySelected.length > 0) {
          setSelectedCategoryIds(
            new Set(previouslySelected.map((category) => category.id))
          );
        } else {
          setSelectedCategoryIds(
            new Set(
              categoryList
                .filter((category) =>
                  DEFAULT_CATEGORY_NAMES.has(category.name.trim().toLowerCase())
                )
                .map((category) => category.id)
            )
          );
        }
      } else {
        errors.push(getApiErrorMessage(categoryResult.reason));
      }

      if (errors.length > 0) {
        setError(errors[0]);
      }
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [authedRequest]);

  useEffect(() => {
    if (status === 'authenticated') {
      void loadPreferences();
    }
  }, [loadPreferences, status]);

  const handleRetry = useCallback(() => {
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);
    void loadPreferences();
  }, [loadPreferences, loading]);

  useEffect(() => {
    return () => {
      loadRequestIdRef.current += 1;
    };
  }, []);

  const toggleCategory = useCallback((id: string) => {
    setSelectedCategoryIds((current) => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }, []);

  const handleFinish = useCallback(async () => {
    if (savingRef.current || loading) {
      return;
    }

    if (categories.length > 0 && selectedCategoryIds.size === 0) {
      setError('Select at least one expense category, or skip for now.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      const tasks: Promise<unknown>[] = [];

      if (currencies.length > 0) {
        tasks.push(
          preferencesApi.updateCurrency(authedRequest, selectedCurrency)
        );
      }

      if (categories.length > 0) {
        const categoryIds = categories
          .filter((category) => selectedCategoryIds.has(category.id))
          .map((category) => category.id);

        tasks.push(
          preferencesApi.saveCategorySelection(authedRequest, categoryIds)
        );
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      router.replace('/home');
    } catch (error) {
      setError(getApiErrorMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    authedRequest,
    categories,
    currencies.length,
    loading,
    router,
    selectedCategoryIds,
    selectedCurrency,
  ]);

  const categoryRows = chunkPairs(categories);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <BrandHeader />

        <View style={styles.main}>
          <View style={styles.headingBlock}>
            <Text style={styles.heading}>Currency &amp; categories</Text>
            <Text style={styles.subheading}>
              Select your primary currency and what you want SpendLens AI to
              track.
            </Text>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={colors.deepNavy} />
              <Text style={styles.loadingText}>Loading your preferences…</Text>
            </View>
          ) : null}

          {!loading && error ? (
            <ErrorBanner variant="error" message={error} />
          ) : null}

          {!loading ? (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Primary currency</Text>

                {currencies.length > 0 ? (
                  <View style={styles.currencyRow} accessibilityRole="radiogroup">
                    {currencies.map((currency) => {
                      const selected = selectedCurrency === currency.code;

                      return (
                        <Pressable
                          key={currency.code}
                          accessibilityRole="radio"
                          accessibilityLabel={`${currency.name} (${currency.code})`}
                          accessibilityState={{ selected }}
                          onPress={() => setSelectedCurrency(currency.code)}
                          disabled={saving}
                          style={({ pressed }) => [
                            styles.currencyButton,
                            selected && styles.currencyButtonSelected,
                            pressed && !selected && styles.pressedSoft,
                          ]}
                        >
                          <Text
                            style={[
                              styles.currencyLabel,
                              selected && styles.currencyLabelSelected,
                            ]}
                          >
                            {currency.code} {currency.symbol}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyText}>
                    Currencies could not be loaded right now.
                  </Text>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Expense categories</Text>

                {categories.length > 0 ? (
                  <View style={styles.categoryList}>
                    {categoryRows.map((row, rowIndex) => (
                      <View key={`row-${rowIndex}`} style={styles.categoryRow}>
                        {row.map((category) => {
                          const selected = selectedCategoryIds.has(category.id);

                          return (
                            <Pressable
                              key={category.id}
                              accessibilityRole="checkbox"
                              accessibilityLabel={category.name}
                              accessibilityState={{ checked: selected }}
                              onPress={() => toggleCategory(category.id)}
                              disabled={saving}
                              style={({ pressed }) => [
                                styles.categoryCard,
                                selected && styles.categoryCardSelected,
                                pressed &&
                                  !selected &&
                                  styles.pressedSoft,
                              ]}
                            >
                              <Ionicons
                                name={getCategoryIcon(category.icon)}
                                size={20}
                                color={selected ? colors.white : colors.deepNavy}
                              />
                              <Text
                                style={[
                                  styles.categoryLabel,
                                  selected && styles.categoryLabelSelected,
                                ]}
                                numberOfLines={2}
                              >
                                {category.name}
                              </Text>
                            </Pressable>
                          );
                        })}

                        {row.length === 1 ? (
                          <View style={styles.categorySpacer} />
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyBox}>
                    <Ionicons
                      name="pricetags-outline"
                      size={22}
                      color={colors.deepNavy}
                    />
                    <Text style={styles.emptyText}>
                      No expense categories are available yet. You can set
                      these up later.
                    </Text>
                  </View>
                )}
              </View>
            </>
          ) : null}
        </View>

        <View style={styles.footer}>
          {!loading && error ? (
            <PrimaryButton
              label="Retry"
              variant="outline"
              onPress={handleRetry}
              disabled={saving}
            />
          ) : null}

          <PrimaryButton
            label="Finish Setup"
            onPress={() => {
              void handleFinish();
            }}
            loading={saving}
            disabled={saving || loading}
          />

          <View style={styles.skipRow}>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.replace('/home')}
              disabled={saving}
              hitSlop={8}
            >
              <Text style={styles.skipLink}>Skip for now</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  main: {
    flexGrow: 1,
    paddingTop: 16,
    gap: 16,
  },
  headingBlock: {
    gap: 4,
  },
  heading: {
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
    color: colors.deepNavy,
  },
  subheading: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  loadingText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  currencyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  currencyButton: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
  },
  currencyButtonSelected: {
    backgroundColor: colors.deepNavy,
  },
  currencyLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  currencyLabelSelected: {
    color: colors.white,
  },
  pressedSoft: {
    opacity: 0.75,
  },
  categoryList: {
    gap: 10,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  categoryCard: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  categoryCardSelected: {
    backgroundColor: colors.deepNavy,
  },
  categoryLabel: {
    flex: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  categoryLabelSelected: {
    color: colors.white,
  },
  categorySpacer: {
    flex: 1,
  },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  emptyText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  footer: {
    marginTop: 24,
    gap: 12,
  },
  skipRow: {
    alignItems: 'center',
  },
  skipLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
    textDecorationLine: 'underline',
  },
});
