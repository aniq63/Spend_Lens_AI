import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type ScrollViewInstance,
  type TextInputInstance,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { TextInput } from '@/components/AppTextInput';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { IconButton } from '@/components/IconButton';
import { LoadingState } from '@/components/LoadingState';
import { SelectSheet, type SelectOption } from '@/components/SelectSheet';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useReceiptDraft } from '@/context/ReceiptDraftContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { getApiErrorMessage } from '@/services/api';
import { cacheKeys } from '@/services/cacheKeys';
import { preferencesApi } from '@/services/preferences';
import { receiptsApi } from '@/services/receipts';
import type {
  ReceiptConfirmItem,
  ReceiptConfirmRequest,
  ReceiptDraft,
} from '@/types/receipt';
import { getCategoryIcon } from '@/utils/categories';
import {
  CURRENCY_CODES,
  isValidIsoDate,
  todayIso,
} from '@/utils/format';
import {
  getConfidenceLabel,
  resolveDraftCurrency,
  SUPPORTED_RECEIPT_CURRENCIES,
} from '@/utils/receipt';

interface EditableItem {
  key: string;
  rawName: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  lineTotal: string;
  categoryName: string;
}

type ItemField = 'rawName' | 'quantity' | 'unit' | 'unitPrice' | 'lineTotal';

type SheetTarget =
  | { type: 'receipt' }
  | { type: 'item'; key: string };

function createItemKey(): string {
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseAmountInput(raw: string): {
  value: number | null;
  invalid: boolean;
} {
  const trimmed = raw.trim().replace(/,/g, '');

  if (!trimmed) {
    return { value: null, invalid: false };
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { value: null, invalid: true };
  }

  const value = Number(trimmed);
  return Number.isFinite(value)
    ? { value, invalid: false }
    : { value: null, invalid: true };
}

export default function ReceiptReviewScreen() {
  const router = useRouter();
  const status = useAuthGuard();
  const { draft } = useReceiptDraft();

  if (status === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <LoadingState message="Loading receipt…" />
      </SafeAreaView>
    );
  }

  if (!draft) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <View style={styles.emptyHeader}>
          <IconButton
            icon="arrow-back"
            accessibilityLabel="Go back"
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
                return;
              }
              router.replace('/home');
            }}
          />
          <Text style={styles.headerTitle}>Review Receipt</Text>
          <View style={styles.headerSide} />
        </View>

        <EmptyState
          icon="receipt-outline"
          title="No receipt in progress"
          message="Scan a receipt or start a manual expense to review it here."
          actionLabel="Add Expense"
          onAction={() => router.replace('/add-expense')}
        />
      </SafeAreaView>
    );
  }

  return <ReceiptReviewForm draft={draft} />;
}

function ReceiptReviewForm({ draft }: { draft: ReceiptDraft }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { authedRequest } = useAuth();
  const { clearDraft } = useReceiptDraft();
  const draftParsed = draft.parsed;
  const isManual = draft.source === 'manual';

  const categoriesResource = useCachedResource(
    cacheKeys.categories,
    () => preferencesApi.getCategories(authedRequest)
  );
  const currencyPreferenceResource = useCachedResource(
    cacheKeys.currencyPreference,
    () => preferencesApi.getCurrencyPreference(authedRequest)
  );

  const categories = useMemo(
    () => categoriesResource.data ?? [],
    [categoriesResource.data]
  );
  const categoryNames = useMemo(
    () => new Set(categories.map((category) => category.name)),
    [categories]
  );
  const categoryOptions = useMemo<SelectOption[]>(
    () =>
      categories.map((category) => ({
        label: category.name,
        value: category.name,
        subtitle: category.is_system ? 'Default category' : 'Custom category',
        icon: getCategoryIcon(category.name, category.icon),
      })),
    [categories]
  );

  const today = todayIso();
  const parsedReceiptDate = draftParsed.receipt_date?.trim() ?? '';
  const parsedReceiptDateIsValid = isValidIsoDate(parsedReceiptDate);
  const parsedReceiptDateIsCurrentMonth =
    parsedReceiptDateIsValid &&
    parsedReceiptDate.slice(0, 7) === today.slice(0, 7);
  const initialDate = parsedReceiptDateIsCurrentMonth
    ? parsedReceiptDate
    : today;
  const overriddenParsedDate =
    !isManual && parsedReceiptDateIsValid && !parsedReceiptDateIsCurrentMonth
      ? parsedReceiptDate
      : null;

  const initialItems = useMemo<EditableItem[]>(
    () =>
      draftParsed.items.map((item, index) => ({
        key: `draft-${index}`,
        rawName: item.raw_name,
        quantity: item.quantity !== null ? String(item.quantity) : '',
        unit: item.unit ?? '',
        unitPrice: item.unit_price !== null ? String(item.unit_price) : '',
        lineTotal: item.line_total !== null ? String(item.line_total) : '',
        categoryName: item.category ?? '',
      })),
    [draftParsed.items]
  );

  const [merchantName, setMerchantName] = useState(
    draftParsed.merchant_name ?? ''
  );
  const [receiptDate, setReceiptDate] = useState(initialDate);
  const [receiptCategory, setReceiptCategory] = useState(
    draftParsed.receipt_category ?? ''
  );
  const [paymentMethod, setPaymentMethod] = useState('');
  const [subtotal, setSubtotal] = useState(
    draftParsed.subtotal !== null ? String(draftParsed.subtotal) : ''
  );
  const [discount, setDiscount] = useState(
    draftParsed.discount !== null ? String(draftParsed.discount) : ''
  );
  const [tax, setTax] = useState(
    draftParsed.tax !== null ? String(draftParsed.tax) : ''
  );
  const [total, setTotal] = useState(
    draftParsed.total !== null ? String(draftParsed.total) : ''
  );
  const [currencyChoice, setCurrencyChoice] = useState<string | null>(null);
  const [items, setItems] = useState<EditableItem[]>(initialItems);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sheetTarget, setSheetTarget] = useState<SheetTarget | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const merchantInputRef = useRef<TextInputInstance>(null);
  const syncedCategoriesRef = useRef(false);

  useEffect(() => {
    if (!categoriesResource.data || syncedCategoriesRef.current) {
      return;
    }

    syncedCategoriesRef.current = true;

    setReceiptCategory((previous) =>
      previous && categoryNames.has(previous) ? previous : ''
    );
    setItems((previous) =>
      previous.map((item) => ({
        ...item,
        categoryName:
          item.categoryName && categoryNames.has(item.categoryName)
            ? item.categoryName
            : '',
      }))
    );
  }, [categoriesResource.data, categoryNames]);

  const preferredCurrency =
    currencyPreferenceResource.data?.preferred_currency_code;
  const currency =
    currencyChoice ??
    resolveDraftCurrency(draftParsed.currency_code, preferredCurrency);
  const supportedCurrency = SUPPORTED_RECEIPT_CURRENCIES.includes(currency)
    ? currency
    : 'USD';

  const reviewNotes = useMemo(
    () =>
      Array.from(
        new Set([...draft.warnings, ...draftParsed.notes])
      ).filter((note) => note.trim().length > 0),
    [draft.warnings, draftParsed.notes]
  );

  const confidence = getConfidenceLabel(draft.ocrConfidence);

  const clearFieldError = useCallback((key: string) => {
    setErrors((previous) => {
      if (!(key in previous)) {
        return previous;
      }

      const next = { ...previous };
      delete next[key];
      return next;
    });
    setFormError(null);
    setSubmitError(null);
  }, []);

  const itemError = (key: string, field: string): string | undefined =>
    errors[`item:${key}:${field}`];

  const updateItem = (
    key: string,
    field: ItemField,
    value: string
  ): void => {
    setItems((previous) =>
      previous.map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    );
    clearFieldError(`item:${key}:${field}`);
  };

  const updateItemCategory = useCallback(
    (key: string, value: string): void => {
      setItems((previous) =>
        previous.map((item) =>
          item.key === key ? { ...item, categoryName: value } : item
        )
      );
      clearFieldError(`item:${key}:categoryName`);
    },
    [clearFieldError]
  );

  const handleAddItem = useCallback(() => {
    if (submitting) {
      return;
    }

    const defaultCategory =
      receiptCategory ||
      (categoryNames.size === 1 ? Array.from(categoryNames)[0] : '');

    setItems((previous) => [
      ...previous,
      {
        key: createItemKey(),
        rawName: '',
        quantity: '1',
        unit: '',
        unitPrice: '',
        lineTotal: '',
        categoryName: defaultCategory,
      },
    ]);
    clearFieldError('items');
  }, [categoryNames, clearFieldError, receiptCategory, submitting]);

  const handleRemoveItem = useCallback((key: string) => {
    setItems((previous) => previous.filter((item) => item.key !== key));
  }, []);

  const handleBack = useCallback(() => {
    if (submitting) {
      return;
    }

    clearDraft();

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [clearDraft, router, submitting]);

  const handleEdit = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    merchantInputRef.current?.focus();
  }, []);

  const handleSheetSelect = useCallback(
    (value: string) => {
      if (!sheetTarget) {
        return;
      }

      if (sheetTarget.type === 'receipt') {
        setReceiptCategory(value);
        clearFieldError('receiptCategory');
        return;
      }

      updateItemCategory(sheetTarget.key, value);
    },
    [clearFieldError, sheetTarget, updateItemCategory]
  );

  const sheetSelectedValue =
    sheetTarget?.type === 'receipt'
      ? receiptCategory
      : sheetTarget?.type === 'item'
        ? items.find((item) => item.key === sheetTarget.key)?.categoryName ??
          ''
        : '';

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    const merchant = merchantName.trim();
    const date = receiptDate.trim();
    const payment = paymentMethod.trim();

    if (merchant.length > 200) {
      nextErrors.merchant = 'Merchant name must be 200 characters or fewer.';
    }

    if (!date) {
      nextErrors.receiptDate = 'Date is required.';
    } else if (!isValidIsoDate(date)) {
      nextErrors.receiptDate = 'Use YYYY-MM-DD, for example 2026-11-27.';
    }

    if (receiptCategory && !categoryNames.has(receiptCategory)) {
      nextErrors.receiptCategory = 'Select an available category.';
    }

    if (payment.length > 100) {
      nextErrors.paymentMethod = 'Payment method must be 100 characters or fewer.';
    }

    if (!SUPPORTED_RECEIPT_CURRENCIES.includes(supportedCurrency)) {
      nextErrors.currency = 'Select a supported currency.';
    }

    const subtotalParsed = parseAmountInput(subtotal);
    if (subtotalParsed.invalid) {
      nextErrors.subtotal = 'Enter a valid amount.';
    }

    const discountParsed = parseAmountInput(discount);
    if (discountParsed.invalid) {
      nextErrors.discount = 'Enter a valid amount.';
    }

    const taxParsed = parseAmountInput(tax);
    if (taxParsed.invalid) {
      nextErrors.tax = 'Enter a valid amount.';
    }

    const totalParsed = parseAmountInput(total);
    if (totalParsed.invalid) {
      nextErrors.total = 'Enter a valid amount.';
    } else if (totalParsed.value === null) {
      nextErrors.total = 'Total is required.';
    }

    if (categoriesResource.data === null) {
      nextErrors.items =
        'Categories are still loading. Wait a moment or retry before saving.';
    } else if (items.length === 0) {
      nextErrors.items = 'Add at least one item before confirming.';
    }

    const builtItems: ReceiptConfirmItem[] = [];

    for (const item of items) {
      const name = item.rawName.trim();
      const quantityParsed = parseAmountInput(item.quantity);
      const unit = item.unit.trim();
      const unitPriceParsed = parseAmountInput(item.unitPrice);
      const lineTotalParsed = parseAmountInput(item.lineTotal);

      let itemValid = true;

      if (!name) {
        nextErrors[`item:${item.key}:rawName`] = 'Item name is required.';
        itemValid = false;
      } else if (name.length > 255) {
        nextErrors[`item:${item.key}:rawName`] =
          'Item name must be 255 characters or fewer.';
        itemValid = false;
      }

      if (quantityParsed.invalid || quantityParsed.value === null) {
        nextErrors[`item:${item.key}:quantity`] = quantityParsed.invalid
          ? 'Enter a valid quantity.'
          : 'Quantity is required.';
        itemValid = false;
      } else if (quantityParsed.value <= 0) {
        nextErrors[`item:${item.key}:quantity`] =
          'Quantity must be greater than 0.';
        itemValid = false;
      }

      if (unit.length > 30) {
        nextErrors[`item:${item.key}:unit`] = 'Unit must be 30 characters or fewer.';
        itemValid = false;
      }

      if (unitPriceParsed.invalid) {
        nextErrors[`item:${item.key}:unitPrice`] = 'Enter a valid price.';
        itemValid = false;
      }

      if (lineTotalParsed.invalid || lineTotalParsed.value === null) {
        nextErrors[`item:${item.key}:lineTotal`] = lineTotalParsed.invalid
          ? 'Enter a valid amount.'
          : 'Line total is required.';
        itemValid = false;
      }

      if (!item.categoryName || !categoryNames.has(item.categoryName)) {
        nextErrors[`item:${item.key}:categoryName`] = 'Select a category.';
        itemValid = false;
      }

      if (
        itemValid &&
        quantityParsed.value !== null &&
        lineTotalParsed.value !== null
      ) {
        builtItems.push({
          raw_name: name,
          normalized_name: name,
          quantity: quantityParsed.value,
          unit: unit || null,
          unit_price: unitPriceParsed.value,
          line_total: lineTotalParsed.value,
          category_name: item.categoryName,
        });
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      setFormError('Please fix the highlighted fields before confirming.');
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    const payload: ReceiptConfirmRequest = {
      merchant_name: merchant || null,
      receipt_date: date,
      receipt_category: receiptCategory || null,
      payment_method: payment || null,
      subtotal: subtotalParsed.value,
      discount: discountParsed.value ?? 0,
      tax: taxParsed.value ?? 0,
      total: totalParsed.value as number,
      currency_code: supportedCurrency,
      items: builtItems,
      ocr_text: isManual ? null : draft.extractedText.trim() ? draft.extractedText : null,
      ocr_confidence: isManual ? null : draft.ocrConfidence,
      source: isManual ? 'manual' : 'ocr',
    };

    setSubmitting(true);
    setErrors({});
    setFormError(null);
    setSubmitError(null);

    try {
      const saved = isManual
        ? await receiptsApi.createManual(authedRequest, payload)
        : await receiptsApi.confirm(authedRequest, payload);

      clearDraft();
      router.replace({
        pathname: '/transaction/[id]',
        params: { id: saved.id },
      });
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
      setSubmitting(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [
    authedRequest,
    categoriesResource.data,
    categoryNames,
    clearDraft,
    discount,
    draft,
    isManual,
    items,
    merchantName,
    paymentMethod,
    receiptCategory,
    receiptDate,
    router,
    subtotal,
    submitting,
    supportedCurrency,
    tax,
    total,
  ]);

  const confidencePalette =
    confidence.tone === 'success'
      ? {
          backgroundColor: colors.successContainer,
          color: colors.onSuccessContainer,
          icon: 'shield-checkmark' as const,
        }
      : confidence.tone === 'warning'
        ? {
            backgroundColor: colors.warningContainer,
            color: colors.onWarningContainer,
            icon: 'alert-circle' as const,
          }
        : {
            backgroundColor: colors.errorContainer,
            color: colors.onErrorContainer,
            icon: 'alert-circle' as const,
          };

  const bannerMessage = formError ?? submitError;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <IconButton
          icon="arrow-back"
          accessibilityLabel="Go back"
          onPress={handleBack}
          size={40}
          iconSize={20}
          disabled={submitting}
        />

        <Text style={styles.headerTitle} numberOfLines={1}>
          Review Receipt
        </Text>

        {isManual ? (
          <View style={styles.manualBadge}>
            <Ionicons name="create-outline" size={14} color={colors.deepNavy} />
            <Text style={styles.manualBadgeText}>Manual</Text>
          </View>
        ) : (
          <View
            accessibilityRole="text"
            style={[
              styles.confidenceBadge,
              { backgroundColor: confidencePalette.backgroundColor },
            ]}
          >
            <Ionicons
              name={confidencePalette.icon}
              size={14}
              color={confidencePalette.color}
            />
            <Text
              style={[
                styles.confidenceBadgeText,
                { color: confidencePalette.color },
              ]}
            >
              {confidence.label}
            </Text>
          </View>
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {bannerMessage ? (
            <ErrorBanner variant="error" message={bannerMessage} />
          ) : null}

          {categoriesResource.error ? (
            <View style={styles.categoryLoadError}>
              <ErrorBanner
                variant="error"
                message={`Could not load categories: ${categoriesResource.error}`}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void categoriesResource.refresh();
                }}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.retryLabel}>Retry categories</Text>
              </Pressable>
            </View>
          ) : null}

          {reviewNotes.length > 0 ? (
            <View style={styles.warningCard}>
              <View style={styles.warningHeader}>
                <Ionicons
                  name="warning-outline"
                  size={16}
                  color={colors.warning}
                />
                <Text style={styles.warningTitle}>Check these details</Text>
              </View>
              {reviewNotes.map((note) => (
                <Text key={note} style={styles.warningText}>
                  • {note}
                </Text>
              ))}
            </View>
          ) : null}

          <View style={styles.section}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Merchant</Text>
              <TextInput
                ref={merchantInputRef}
                value={merchantName}
                onChangeText={(value) => {
                  setMerchantName(value);
                  clearFieldError('merchant');
                }}
                placeholder="e.g. Trader Joe's #142"
                placeholderTextColor={colors.outlineStrong}
                style={[styles.input, errors.merchant && styles.inputError]}
                editable={!submitting}
                maxLength={200}
                autoCapitalize="words"
                returnKeyType="next"
              />
              {errors.merchant ? (
                <Text style={styles.errorText}>{errors.merchant}</Text>
              ) : null}
            </View>

            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.label}>Date</Text>
                <TextInput
                  value={receiptDate}
                  onChangeText={(value) => {
                    setReceiptDate(value);
                    clearFieldError('receiptDate');
                  }}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.outlineStrong}
                  style={[
                    styles.input,
                    styles.tabular,
                    errors.receiptDate && styles.inputError,
                  ]}
                  editable={!submitting}
                  maxLength={10}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                />
              </View>

              <View style={styles.flex}>
                <Text style={styles.label}>Category</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Select receipt category"
                  onPress={() => setSheetTarget({ type: 'receipt' })}
                  disabled={submitting}
                  style={({ pressed }) => [
                    styles.select,
                    errors.receiptCategory && styles.inputError,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.selectText,
                      !receiptCategory && styles.selectPlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {receiptCategory ||
                      (categoriesResource.loading && categories.length === 0
                        ? 'Loading…'
                        : 'Select')}
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>
            </View>

            {errors.receiptDate ? (
              <Text style={styles.errorText}>{errors.receiptDate}</Text>
            ) : null}
            {overriddenParsedDate && receiptDate.trim() === today ? (
              <Text style={styles.helperText}>
                Detected date {overriddenParsedDate} is outside this month, so
                today&apos;s date is used.
              </Text>
            ) : null}
            {errors.receiptCategory ? (
              <Text style={styles.errorText}>{errors.receiptCategory}</Text>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Payment Method</Text>
              <TextInput
                value={paymentMethod}
                onChangeText={(value) => {
                  setPaymentMethod(value);
                  clearFieldError('paymentMethod');
                }}
                placeholder="e.g. Cash, Visa •••• 4821"
                placeholderTextColor={colors.outlineStrong}
                style={[
                  styles.input,
                  errors.paymentMethod && styles.inputError,
                ]}
                editable={!submitting}
                maxLength={100}
                autoCapitalize="words"
              />
              {errors.paymentMethod ? (
                <Text style={styles.errorText}>{errors.paymentMethod}</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Currency</Text>
              <View style={styles.chipRow}>
                {CURRENCY_CODES.map((code) => (
                  <Chip
                    key={code}
                    label={code}
                    selected={supportedCurrency === code}
                    onPress={() => {
                      if (submitting) {
                        return;
                      }
                      setCurrencyChoice(code);
                      clearFieldError('currency');
                    }}
                  />
                ))}
              </View>
              {errors.currency ? (
                <Text style={styles.errorText}>{errors.currency}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.itemsHeader}>
              <Text style={styles.sectionTitle}>
                Extracted Items ({items.length})
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add item"
                onPress={handleAddItem}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.addItemButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="add" size={16} color={colors.deepNavy} />
                <Text style={styles.addItemLabel}>Add item</Text>
              </Pressable>
            </View>

            {errors.items ? (
              <Text style={styles.errorText}>{errors.items}</Text>
            ) : null}

            {items.length === 0 ? (
              <View style={styles.emptyItems}>
                <Ionicons
                  name="receipt-outline"
                  size={20}
                  color={colors.outlineStrong}
                />
                <Text style={styles.emptyItemsText}>
                  {isManual
                    ? 'No items yet. Add at least one item you purchased.'
                    : 'No items were extracted. Add items manually to continue.'}
                </Text>
              </View>
            ) : (
              <View style={styles.itemsList}>
                {items.map((item) => {
                  const nameError = itemError(item.key, 'rawName');
                  const quantityError = itemError(item.key, 'quantity');
                  const unitError = itemError(item.key, 'unit');
                  const unitPriceError = itemError(item.key, 'unitPrice');
                  const lineTotalError = itemError(item.key, 'lineTotal');
                  const categoryError = itemError(item.key, 'categoryName');
                  const hasCategory =
                    Boolean(item.categoryName) &&
                    categoryNames.has(item.categoryName);

                  return (
                    <View key={item.key} style={styles.itemCard}>
                      <View style={styles.itemTopRow}>
                        <TextInput
                          value={item.rawName}
                          onChangeText={(value) =>
                            updateItem(item.key, 'rawName', value)
                          }
                          placeholder="Item name"
                          placeholderTextColor={colors.outlineStrong}
                          style={[
                            styles.itemInput,
                            styles.itemNameInput,
                            nameError && styles.inputError,
                          ]}
                          editable={!submitting}
                          maxLength={255}
                          autoCapitalize="words"
                        />
                        <TextInput
                          value={item.lineTotal}
                          onChangeText={(value) =>
                            updateItem(item.key, 'lineTotal', value)
                          }
                          placeholder="Line total"
                          placeholderTextColor={colors.outlineStrong}
                          keyboardType="decimal-pad"
                          style={[
                            styles.itemInput,
                            styles.itemAmountInput,
                            styles.tabular,
                            lineTotalError && styles.inputError,
                          ]}
                          editable={!submitting}
                        />
                      </View>

                      {nameError ? (
                        <Text style={styles.errorText}>{nameError}</Text>
                      ) : null}
                      {lineTotalError ? (
                        <Text style={styles.errorText}>{lineTotalError}</Text>
                      ) : null}

                      <View style={styles.metaRow}>
                        <View style={styles.metaField}>
                          <Text style={styles.metaLabel}>Qty</Text>
                          <TextInput
                            value={item.quantity}
                            onChangeText={(value) =>
                              updateItem(item.key, 'quantity', value)
                            }
                            placeholder="1"
                            placeholderTextColor={colors.outlineStrong}
                            keyboardType="decimal-pad"
                            style={[
                              styles.metaInput,
                              styles.tabular,
                              quantityError && styles.inputError,
                            ]}
                            editable={!submitting}
                          />
                        </View>
                        <View style={styles.metaField}>
                          <Text style={styles.metaLabel}>Unit</Text>
                          <TextInput
                            value={item.unit}
                            onChangeText={(value) =>
                              updateItem(item.key, 'unit', value)
                            }
                            placeholder="pcs"
                            placeholderTextColor={colors.outlineStrong}
                            style={[
                              styles.metaInput,
                              unitError && styles.inputError,
                            ]}
                            editable={!submitting}
                            maxLength={30}
                          />
                        </View>
                        <View style={styles.metaField}>
                          <Text style={styles.metaLabel}>Unit price</Text>
                          <TextInput
                            value={item.unitPrice}
                            onChangeText={(value) =>
                              updateItem(item.key, 'unitPrice', value)
                            }
                            placeholder="0.00"
                            placeholderTextColor={colors.outlineStrong}
                            keyboardType="decimal-pad"
                            style={[
                              styles.metaInput,
                              styles.tabular,
                              unitPriceError && styles.inputError,
                            ]}
                            editable={!submitting}
                          />
                        </View>
                      </View>

                      {quantityError ? (
                        <Text style={styles.errorText}>{quantityError}</Text>
                      ) : null}
                      {unitError ? (
                        <Text style={styles.errorText}>{unitError}</Text>
                      ) : null}
                      {unitPriceError ? (
                        <Text style={styles.errorText}>{unitPriceError}</Text>
                      ) : null}

                      <View style={styles.itemBottomRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Category for ${item.rawName || 'item'}`}
                          onPress={() =>
                            setSheetTarget({ type: 'item', key: item.key })
                          }
                          disabled={submitting}
                          style={({ pressed }) => [
                            styles.categoryPill,
                            !hasCategory && styles.categoryPillMissing,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryPillText,
                              !hasCategory && styles.categoryPillTextMissing,
                            ]}
                            numberOfLines={1}
                          >
                            {hasCategory ? item.categoryName : 'Select category'}
                          </Text>
                          <Ionicons
                            name="chevron-down"
                            size={14}
                            color={
                              hasCategory
                                ? colors.deepNavy
                                : colors.onErrorContainer
                            }
                          />
                        </Pressable>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.rawName || 'item'}`}
                          onPress={() => handleRemoveItem(item.key)}
                          disabled={submitting}
                          hitSlop={8}
                          style={({ pressed }) => [
                            styles.removeButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={18}
                            color={colors.error}
                          />
                        </Pressable>
                      </View>

                      {categoryError ? (
                        <Text style={styles.errorText}>{categoryError}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}

            <View style={styles.totalsBlock}>
              <View style={styles.divider} />

              <View style={styles.totalRow}>
                <Text style={styles.totalRowLabel}>Subtotal</Text>
                <TextInput
                  value={subtotal}
                  onChangeText={(value) => {
                    setSubtotal(value);
                    clearFieldError('subtotal');
                  }}
                  placeholder="Optional"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={[
                    styles.totalRowInput,
                    styles.tabular,
                    errors.subtotal && styles.inputError,
                  ]}
                  editable={!submitting}
                />
              </View>
              {errors.subtotal ? (
                <Text style={styles.errorText}>{errors.subtotal}</Text>
              ) : null}

              <View style={styles.totalRow}>
                <Text style={styles.totalRowLabel}>Discount</Text>
                <TextInput
                  value={discount}
                  onChangeText={(value) => {
                    setDiscount(value);
                    clearFieldError('discount');
                  }}
                  placeholder="0.00"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={[
                    styles.totalRowInput,
                    styles.tabular,
                    errors.discount && styles.inputError,
                  ]}
                  editable={!submitting}
                />
              </View>
              {errors.discount ? (
                <Text style={styles.errorText}>{errors.discount}</Text>
              ) : null}

              <View style={styles.totalRow}>
                <Text style={styles.totalRowLabel}>Tax</Text>
                <TextInput
                  value={tax}
                  onChangeText={(value) => {
                    setTax(value);
                    clearFieldError('tax');
                  }}
                  placeholder="0.00"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={[
                    styles.totalRowInput,
                    styles.tabular,
                    errors.tax && styles.inputError,
                  ]}
                  editable={!submitting}
                />
              </View>
              {errors.tax ? (
                <Text style={styles.errorText}>{errors.tax}</Text>
              ) : null}

              <View style={styles.divider} />

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <TextInput
                  value={total}
                  onChangeText={(value) => {
                    setTotal(value);
                    clearFieldError('total');
                  }}
                  placeholder="0.00"
                  placeholderTextColor={colors.outlineStrong}
                  keyboardType="decimal-pad"
                  style={[
                    styles.totalValueInput,
                    styles.tabular,
                    errors.total && styles.inputError,
                  ]}
                  editable={!submitting}
                />
              </View>
              {errors.total ? (
                <Text style={styles.errorText}>{errors.total}</Text>
              ) : null}
            </View>
          </View>
        </ScrollView>

        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 12) + 2 },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit first field"
            onPress={handleEdit}
            disabled={submitting}
            style={({ pressed }) => [
              styles.footerButton,
              styles.secondaryButton,
              submitting && styles.buttonDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="pencil" size={16} color={colors.deepNavy} />
            <Text style={styles.secondaryLabel}>Edit</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isManual ? 'Save Expense' : 'Confirm receipt'}
            accessibilityState={{ busy: submitting, disabled: submitting }}
            onPress={() => {
              void handleSubmit();
            }}
            disabled={submitting}
            style={({ pressed }) => [
              styles.footerButton,
              styles.primaryButton,
              submitting && styles.buttonDisabled,
              pressed && styles.pressed,
            ]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons name="checkmark" size={18} color={colors.white} />
            )}
            <Text style={styles.primaryLabel}>
              {submitting ? 'Saving…' : isManual ? 'Save Expense' : 'Confirm'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <SelectSheet
        visible={sheetTarget !== null}
        title={
          sheetTarget?.type === 'receipt'
            ? 'Receipt Category'
            : 'Item Category'
        }
        options={categoryOptions}
        selectedValue={sheetSelectedValue}
        onSelect={handleSheetSelect}
        onClose={() => setSheetTarget(null)}
        allowClear={sheetTarget?.type === 'receipt'}
        clearLabel="No receipt category"
        emptyMessage={
          categoriesResource.loading
            ? 'Loading categories…'
            : 'No categories available for your account.'
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
  },
  flex: {
    flex: 1,
  },
  emptyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    backgroundColor: colors.white,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.deepNavy,
  },
  headerSide: {
    width: 40,
  },
  confidenceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  confidenceBadgeText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
  },
  manualBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  manualBadgeText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.deepNavy,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 16,
  },
  categoryLoadError: {
    gap: 6,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  retryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  warningCard: {
    backgroundColor: colors.warningContainer,
    borderRadius: radius.lg,
    padding: 12,
    gap: 4,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  warningTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.onWarningContainer,
  },
  warningText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.onWarningContainer,
  },
  section: {
    backgroundColor: colors.softBlueGrey,
    borderRadius: radius.lg,
    padding: 16,
    gap: 12,
  },
  fieldGroup: {
    gap: 4,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  input: {
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.error,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  select: {
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  selectText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  selectPlaceholder: {
    color: colors.outlineStrong,
  },
  errorText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.error,
  },
  helperText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  itemsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  addItemButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  addItemLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  emptyItems: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  emptyItemsText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  itemsList: {
    gap: 10,
  },
  itemCard: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: 10,
    gap: 8,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemInput: {
    minHeight: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  itemNameInput: {
    flex: 1,
  },
  itemAmountInput: {
    width: 96,
    textAlign: 'right',
  },
  metaRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metaField: {
    flex: 1,
    gap: 2,
  },
  metaLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  metaInput: {
    minHeight: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.white,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textPrimary,
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '82%',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  categoryPillMissing: {
    backgroundColor: colors.errorContainer,
  },
  categoryPillText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  categoryPillTextMissing: {
    color: colors.onErrorContainer,
  },
  removeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalsBlock: {
    gap: 8,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.divider,
    marginVertical: 2,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  totalRowLabel: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  totalRowInput: {
    width: 112,
    minHeight: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.white,
    paddingHorizontal: 8,
    paddingVertical: 6,
    textAlign: 'right',
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textPrimary,
  },
  totalLabel: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.deepNavy,
  },
  totalValueInput: {
    width: 132,
    minHeight: 42,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.white,
    paddingHorizontal: 8,
    paddingVertical: 6,
    textAlign: 'right',
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 28,
    color: colors.deepNavy,
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  footerButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: radius.md,
  },
  secondaryButton: {
    backgroundColor: colors.softBlueGrey,
  },
  secondaryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.deepNavy,
  },
  primaryButton: {
    backgroundColor: colors.deepNavy,
  },
  primaryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.white,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.75,
  },
});
