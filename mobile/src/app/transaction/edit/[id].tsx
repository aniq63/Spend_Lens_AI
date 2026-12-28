import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type KeyboardTypeOptions,
  type ScrollViewInstance,
} from 'react-native';
import { Text } from '@/components/AppText';
import { TextInput } from '@/components/AppTextInput';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { IconButton } from '@/components/IconButton';
import { LoadingState } from '@/components/LoadingState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import {
  SelectSheet,
  type SelectOption,
} from '@/components/SelectSheet';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { cacheKeys } from '@/services/cacheKeys';
import { getApiErrorMessage } from '@/services/api';
import { preferencesApi } from '@/services/preferences';
import { transactionsApi } from '@/services/transactions';
import { CURRENCY_CODES, isValidIsoDate, toNumber } from '@/utils/format';
import type { TransactionUpdate } from '@/types/transaction';

interface ItemForm {
  key: string;
  id?: string;
  raw_name: string;
  quantity: string;
  unit: string;
  unit_price: string;
  line_total: string;
  category_id: string | null;
  fallbackCategoryName: string | null;
}

type CategoryTarget =
  | { type: 'receipt' }
  | { type: 'item'; key: string }
  | null;

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  optional?: boolean;
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline = false,
  optional = false,
}: FormFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>
        {label}
        {optional ? <Text style={styles.optionalTag}> (optional)</Text> : null}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.outlineStrong}
        keyboardType={keyboardType ?? 'default'}
        multiline={multiline}
        autoCorrect={false}
        style={[styles.input, multiline && styles.inputMultiline]}
        accessibilityLabel={label}
      />
    </View>
  );
}

function toInputString(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  const numeric = toNumber(value);
  return String(numeric);
}

export default function EditTransactionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';

  const scrollRef = useRef<ScrollViewInstance>(null);
  const initializedIdRef = useRef<string | null>(null);
  const newItemCounterRef = useRef(0);

  const [merchant, setMerchant] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [currency, setCurrency] = useState<string>('USD');
  const [subtotal, setSubtotal] = useState('');
  const [discount, setDiscount] = useState('0');
  const [tax, setTax] = useState('0');
  const [total, setTotal] = useState('');
  const [receiptCategoryId, setReceiptCategoryId] = useState<string | null>(
    null
  );
  const [items, setItems] = useState<ItemForm[]>([]);
  const [categoryTarget, setCategoryTarget] = useState<CategoryTarget>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const detailResource = useCachedResource(
    id ? cacheKeys.transactionDetail(id) : null,
    authenticated && id
      ? () => transactionsApi.get(authedRequest, id)
      : null,
    { enabled: authenticated && Boolean(id) }
  );

  const categoriesResource = useCachedResource(
    cacheKeys.categories,
    authenticated ? () => preferencesApi.getCategories(authedRequest) : null,
    { enabled: authenticated }
  );

  const detail = detailResource.data;

  useEffect(() => {
    if (!detail || initializedIdRef.current === detail.id) {
      return;
    }

    initializedIdRef.current = detail.id;
    setMerchant(detail.merchant_name ?? '');
    setReceiptDate(detail.receipt_date);
    setDescription(detail.description ?? '');
    setNotes(detail.notes ?? '');
    setCurrency((detail.currency_code || 'USD').toUpperCase());
    setSubtotal(
      detail.subtotal === null || detail.subtotal === undefined
        ? ''
        : toInputString(detail.subtotal)
    );
    setDiscount(String(toNumber(detail.discount)));
    setTax(String(toNumber(detail.tax)));
    setTotal(toInputString(detail.total));
    setReceiptCategoryId(detail.category_id ?? null);
    setItems(
      detail.items.map((item) => ({
        key: item.id,
        id: item.id,
        raw_name: item.raw_name || item.normalized_name,
        quantity: toInputString(item.quantity),
        unit: item.unit ?? '',
        unit_price:
          item.unit_price === null || item.unit_price === undefined
            ? ''
            : toInputString(item.unit_price),
        line_total: toInputString(item.line_total),
        category_id: item.category_id ?? null,
        fallbackCategoryName: item.category_name ?? null,
      }))
    );
  }, [detail]);

  const allCategories = useMemo(
    () => categoriesResource.data ?? [],
    [categoriesResource.data]
  );

  const availableCategories = useMemo(() => {
    const selected = allCategories.filter((category) => category.is_selected);
    return selected.length > 0 ? selected : allCategories;
  }, [allCategories]);

  const categoryOptions = useMemo<SelectOption[]>(
    () =>
      availableCategories.map((category) => ({
        label: category.name,
        value: category.id,
      })),
    [availableCategories]
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const category of allCategories) {
      map.set(category.id, category.name);
    }
    return map;
  }, [allCategories]);

  const receiptCategoryName = receiptCategoryId
    ? categoryNameById.get(receiptCategoryId) ??
      detail?.category_name ??
      'Selected category'
    : null;

  const showFormError = useCallback((message: string) => {
    setFormError(message);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);

  const updateItem = useCallback(
    (key: string, patch: Partial<ItemForm>) => {
      setItems((previous) =>
        previous.map((item) =>
          item.key === key ? { ...item, ...patch } : item
        )
      );
    },
    []
  );

  const removeItem = useCallback((key: string) => {
    setItems((previous) => previous.filter((item) => item.key !== key));
  }, []);

  const addItem = useCallback(() => {
    newItemCounterRef.current += 1;
    setItems((previous) => [
      ...previous,
      {
        key: `new-${newItemCounterRef.current}`,
        raw_name: '',
        quantity: '1',
        unit: '',
        unit_price: '',
        line_total: '',
        category_id: receiptCategoryId,
        fallbackCategoryName: null,
      },
    ]);
  }, [receiptCategoryId]);

  const handleSelectCategory = useCallback(
    (value: string) => {
      const target = categoryTarget;

      if (!target) {
        return;
      }

      if (target.type === 'receipt') {
        setReceiptCategoryId(value || null);
      } else {
        updateItem(target.key, { category_id: value || null });
      }

      setCategoryTarget(null);
    },
    [categoryTarget, updateItem]
  );

  const activeCategoryOptions = useMemo<SelectOption[]>(() => {
    if (!categoryTarget) {
      return categoryOptions;
    }

    if (categoryTarget.type === 'item') {
      const item = items.find((entry) => entry.key === categoryTarget.key);
      const currentId = item?.category_id ?? null;

      if (
        currentId &&
        !categoryOptions.some((option) => option.value === currentId)
      ) {
        return [
          {
            label:
              item?.fallbackCategoryName ??
              categoryNameById.get(currentId) ??
              'Current category',
            value: currentId,
          },
          ...categoryOptions,
        ];
      }
    } else if (
      receiptCategoryId &&
      !categoryOptions.some((option) => option.value === receiptCategoryId)
    ) {
      return [
        {
          label: receiptCategoryName ?? 'Current category',
          value: receiptCategoryId,
        },
        ...categoryOptions,
      ];
    }

    return categoryOptions;
  }, [
    categoryNameById,
    categoryOptions,
    categoryTarget,
    items,
    receiptCategoryId,
    receiptCategoryName,
  ]);

  const activeCategorySelectedValue =
    categoryTarget?.type === 'receipt'
      ? receiptCategoryId ?? ''
      : categoryTarget?.type === 'item'
        ? items.find((item) => item.key === categoryTarget.key)?.category_id ??
          ''
        : '';

  const handleSave = useCallback(async () => {
    if (!detail || saving || !id) {
      return;
    }

    setFormError(null);

    const trimmedDate = receiptDate.trim();

    if (!isValidIsoDate(trimmedDate)) {
      showFormError('Enter a valid receipt date in YYYY-MM-DD format.');
      return;
    }

    const totalValue = total.trim() === '' ? NaN : Number(total.trim());

    if (!Number.isFinite(totalValue) || totalValue < 0) {
      showFormError('Enter a valid total amount.');
      return;
    }

    let subtotalValue: number | null = null;
    if (subtotal.trim() !== '') {
      subtotalValue = Number(subtotal.trim());
      if (!Number.isFinite(subtotalValue) || subtotalValue < 0) {
        showFormError('Enter a valid subtotal amount or leave it blank.');
        return;
      }
    }

    const discountValue = discount.trim() === '' ? 0 : Number(discount.trim());
    if (!Number.isFinite(discountValue) || discountValue < 0) {
      showFormError('Enter a valid discount amount.');
      return;
    }

    const taxValue = tax.trim() === '' ? 0 : Number(tax.trim());
    if (!Number.isFinite(taxValue) || taxValue < 0) {
      showFormError('Enter a valid tax amount.');
      return;
    }

    const itemsPayload: NonNullable<TransactionUpdate['items']> = [];

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const rawName = item.raw_name.trim();

      if (!rawName) {
        showFormError(`Item ${index + 1} needs a name.`);
        return;
      }

      const quantityValue = Number(item.quantity.trim());

      if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
        showFormError(
          `Item ${index + 1} needs a quantity greater than zero.`
        );
        return;
      }

      if (item.line_total.trim() === '') {
        showFormError(`Item ${index + 1} needs a line total.`);
        return;
      }

      const lineTotalValue = Number(item.line_total.trim());

      if (!Number.isFinite(lineTotalValue) || lineTotalValue < 0) {
        showFormError(
          `Item ${index + 1} needs a valid line total.`
        );
        return;
      }

      let unitPriceValue: number | null = null;

      if (item.unit_price.trim() !== '') {
        unitPriceValue = Number(item.unit_price.trim());

        if (!Number.isFinite(unitPriceValue) || unitPriceValue < 0) {
          showFormError(
            `Item ${index + 1} has an invalid unit price.`
          );
          return;
        }
      }

      const trimmedUnit = item.unit.trim();

      itemsPayload.push({
        ...(item.id ? { id: item.id } : {}),
        raw_name: rawName,
        quantity: quantityValue,
        unit: trimmedUnit || null,
        unit_price: unitPriceValue,
        line_total: lineTotalValue,
        category_id: item.category_id ?? null,
      });
    }

    const keptExistingIds = new Set(
      items
        .map((item) => item.id)
        .filter((value): value is string => Boolean(value))
    );
    const deleteItemIds = detail.items
      .map((item) => item.id)
      .filter((itemId) => !keptExistingIds.has(itemId));

    const payload: TransactionUpdate = {
      receipt_date: trimmedDate,
      currency_code: currency,
      description: description.trim() || null,
      notes: notes.trim() || null,
      subtotal: subtotalValue,
      discount: discountValue,
      tax: taxValue,
      total: totalValue,
      items: itemsPayload,
      delete_item_ids: deleteItemIds,
    };

    const originalMerchant = (detail.merchant_name ?? '').trim();
    const nextMerchant = merchant.trim();

    if (nextMerchant !== originalMerchant) {
      payload.merchant_name = nextMerchant || null;
    }

    const originalCategoryId = detail.category_id ?? null;
    const nextCategoryId = receiptCategoryId ?? null;

    if (nextCategoryId !== originalCategoryId) {
      payload.category_id = nextCategoryId;
    }

    setSaving(true);

    try {
      await transactionsApi.update(authedRequest, id, payload);

      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace({ pathname: '/transaction/[id]', params: { id } });
      }
    } catch (error) {
      showFormError(getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [
    authedRequest,
    currency,
    description,
    detail,
    discount,
    id,
    items,
    merchant,
    notes,
    receiptCategoryId,
    receiptDate,
    router,
    saving,
    showFormError,
    subtotal,
    tax,
    total,
  ]);

  const categorySheetTitle =
    categoryTarget?.type === 'receipt'
      ? 'Receipt category'
      : 'Item category';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Edit Receipt"
        fallbackHref={
          id
            ? { pathname: '/transaction/[id]', params: { id } }
            : '/transactions'
        }
        bordered
      />

      {!id ? (
        <EmptyState
          icon="receipt-outline"
          title="Receipt not found"
          message="This edit link is missing an identifier."
          actionLabel="Back to transactions"
          onAction={() => router.replace('/transactions')}
        />
      ) : detailResource.loading && !detail ? (
        <LoadingState message="Loading receipt…" style={styles.loading} />
      ) : detailResource.error && !detail ? (
        <View style={styles.errorWrap}>
          <ErrorBanner variant="error" message={detailResource.error} />
          <PrimaryButton
            label="Retry"
            variant="outline"
            onPress={() => {
              void detailResource.refresh();
            }}
          />
        </View>
      ) : detail ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {detailResource.error ? (
              <ErrorBanner variant="error" message={detailResource.error} />
            ) : null}

            {formError ? (
              <ErrorBanner variant="error" message={formError} />
            ) : null}

            {categoriesResource.error ? (
              <View style={styles.inlineNotice}>
                <Text style={styles.inlineNoticeText}>
                  Categories couldn&apos;t be loaded, so category pickers may be
                  empty. Other fields can still be edited.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void categoriesResource.refresh();
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.inlineNoticeLink}>Retry</Text>
                </Pressable>
              </View>
            ) : null}

            <Card variant="low" padding={16} style={styles.section}>
              <Text style={styles.sectionTitle}>Receipt details</Text>

              <FormField
                label="Merchant name"
                value={merchant}
                onChangeText={setMerchant}
                placeholder="e.g. Trader Joe's"
                optional
              />

              <FormField
                label="Receipt date"
                value={receiptDate}
                onChangeText={setReceiptDate}
                placeholder="YYYY-MM-DD"
              />

              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Receipt category</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Receipt category: ${
                    receiptCategoryName ?? 'None'
                  }`}
                  onPress={() => setCategoryTarget({ type: 'receipt' })}
                  style={({ pressed }) => [
                    styles.selectField,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.selectFieldText,
                      !receiptCategoryName && styles.selectFieldPlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {receiptCategoryName ?? 'No category'}
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Currency</Text>
                <View style={styles.currencyRow}>
                  {CURRENCY_CODES.map((code) => {
                    const selected = currency === code;

                    return (
                      <Pressable
                        key={code}
                        accessibilityRole="radio"
                        accessibilityLabel={code}
                        accessibilityState={{ selected }}
                        onPress={() => setCurrency(code)}
                        style={({ pressed }) => [
                          styles.currencyOption,
                          selected && styles.currencyOptionSelected,
                          pressed && !selected && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.currencyOptionText,
                            selected && styles.currencyOptionTextSelected,
                          ]}
                        >
                          {code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <FormField
                label="Description"
                value={description}
                onChangeText={setDescription}
                placeholder="Short note about this purchase"
                optional
              />

              <FormField
                label="Notes"
                value={notes}
                onChangeText={setNotes}
                placeholder="Anything else to remember"
                multiline
                optional
              />
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <Text style={styles.sectionTitle}>Amounts</Text>

              <View style={styles.amountGrid}>
                <View style={styles.amountCell}>
                  <FormField
                    label="Subtotal"
                    value={subtotal}
                    onChangeText={setSubtotal}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    optional
                  />
                </View>
                <View style={styles.amountCell}>
                  <FormField
                    label="Discount"
                    value={discount}
                    onChangeText={setDiscount}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    optional
                  />
                </View>
                <View style={styles.amountCell}>
                  <FormField
                    label="Tax"
                    value={tax}
                    onChangeText={setTax}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    optional
                  />
                </View>
                <View style={styles.amountCell}>
                  <FormField
                    label="Total"
                    value={total}
                    onChangeText={setTotal}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Items</Text>
                <Text style={styles.itemCount}>
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </Text>
              </View>

              {items.length === 0 ? (
                <Text style={styles.emptyItemsText}>
                  This receipt has no item lines. Add one below if you want to
                  track individual products.
                </Text>
              ) : null}

              {items.map((item, index) => {
                const categoryName = item.category_id
                  ? categoryNameById.get(item.category_id) ??
                    item.fallbackCategoryName ??
                    'Selected category'
                  : null;

                return (
                  <View key={item.key} style={styles.itemCard}>
                    <View style={styles.itemHeader}>
                      <Text style={styles.itemTitle}>Item {index + 1}</Text>
                      <IconButton
                        icon="trash-outline"
                        accessibilityLabel={`Remove item ${index + 1}`}
                        onPress={() => removeItem(item.key)}
                        size={32}
                        iconSize={16}
                        backgroundColor={colors.errorContainer}
                        iconColor={colors.error}
                      />
                    </View>

                    <FormField
                      label="Item name"
                      value={item.raw_name}
                      onChangeText={(value) =>
                        updateItem(item.key, { raw_name: value })
                      }
                      placeholder="e.g. Organic Whole Milk"
                    />

                    <View style={styles.itemRow}>
                      <View style={styles.itemCellSmall}>
                        <FormField
                          label="Qty"
                          value={item.quantity}
                          onChangeText={(value) =>
                            updateItem(item.key, { quantity: value })
                          }
                          placeholder="1"
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <View style={styles.itemCellSmall}>
                        <FormField
                          label="Unit"
                          value={item.unit}
                          onChangeText={(value) =>
                            updateItem(item.key, { unit: value })
                          }
                          placeholder="pcs"
                          optional
                        />
                      </View>
                      <View style={styles.itemCell}>
                        <FormField
                          label="Unit price"
                          value={item.unit_price}
                          onChangeText={(value) =>
                            updateItem(item.key, { unit_price: value })
                          }
                          placeholder="0.00"
                          keyboardType="decimal-pad"
                          optional
                        />
                      </View>
                    </View>

                    <View style={styles.itemRow}>
                      <View style={styles.itemCell}>
                        <FormField
                          label="Line total"
                          value={item.line_total}
                          onChangeText={(value) =>
                            updateItem(item.key, { line_total: value })
                          }
                          placeholder="0.00"
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <View style={styles.itemCell}>
                        <View style={styles.field}>
                          <Text style={styles.fieldLabel}>Category</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Item ${
                              index + 1
                            } category: ${categoryName ?? 'None'}`}
                            onPress={() =>
                              setCategoryTarget({ type: 'item', key: item.key })
                            }
                            style={({ pressed }) => [
                              styles.selectField,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.selectFieldText,
                                !categoryName && styles.selectFieldPlaceholder,
                              ]}
                              numberOfLines={1}
                            >
                              {categoryName ?? 'No category'}
                            </Text>
                            <Ionicons
                              name="chevron-down"
                              size={16}
                              color={colors.textSecondary}
                            />
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add item"
                onPress={addItem}
                style={({ pressed }) => [
                  styles.addItemButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={20}
                  color={colors.deepNavy}
                />
                <Text style={styles.addItemLabel}>Add item</Text>
              </Pressable>
            </Card>
          </ScrollView>

          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom, 14) },
            ]}
          >
            <PrimaryButton
              label="Save Changes"
              onPress={() => {
                void handleSave();
              }}
              loading={saving}
              disabled={saving}
            />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <EmptyState
          icon="receipt-outline"
          title="Receipt not found"
          message="We couldn't find this transaction. It may have been deleted."
          actionLabel="Back to transactions"
          onAction={() => router.replace('/transactions')}
        />
      )}

      <SelectSheet
        visible={categoryTarget !== null}
        title={categorySheetTitle}
        options={activeCategoryOptions}
        selectedValue={activeCategorySelectedValue}
        onSelect={handleSelectCategory}
        onClose={() => setCategoryTarget(null)}
        allowClear
        clearLabel="No category"
        emptyMessage={
          categoriesResource.loading
            ? 'Loading categories…'
            : 'No categories available.'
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
  loading: {
    paddingTop: 48,
  },
  errorWrap: {
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 12,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 16,
  },
  inlineNotice: {
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.warningContainer,
    gap: 6,
  },
  inlineNoticeText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.onWarningContainer,
  },
  inlineNoticeLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.deepNavy,
    textDecorationLine: 'underline',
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
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  itemCount: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  optionalTag: {
    fontFamily: fonts.body,
    color: colors.outlineStrong,
  },
  input: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  inputMultiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  selectField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  selectFieldText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  selectFieldPlaceholder: {
    color: colors.outlineStrong,
  },
  currencyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  currencyOption: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.outline,
    alignItems: 'center',
  },
  currencyOptionSelected: {
    backgroundColor: colors.deepNavy,
    borderColor: colors.deepNavy,
  },
  currencyOptionText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  currencyOptionTextSelected: {
    color: colors.white,
  },
  amountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  amountCell: {
    flexGrow: 1,
    flexBasis: '46%',
  },
  emptyItemsText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  itemCard: {
    borderRadius: radius.md,
    backgroundColor: colors.white,
    padding: 12,
    gap: 10,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  itemCell: {
    flex: 1,
  },
  itemCellSmall: {
    width: 68,
  },
  addItemButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.deepNavy,
    borderStyle: 'dashed',
  },
  addItemLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: {
    opacity: 0.7,
  },
});
