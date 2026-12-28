import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LoadingState } from '@/components/LoadingState';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useCachedResource } from '@/hooks/useCachedResource';
import { cacheKeys } from '@/services/cacheKeys';
import { getApiErrorMessage } from '@/services/api';
import { transactionsApi } from '@/services/transactions';
import { getCategoryIcon, getMerchantIcon } from '@/utils/categories';
import { formatDateShort, formatMoney, toNumber } from '@/utils/format';

function getSourceLabel(source: string): string {
  const normalized = (source ?? '').toLowerCase();

  if (normalized === 'ocr') {
    return 'Receipt scanned';
  }

  if (normalized === 'manual') {
    return 'Added manually';
  }

  return source || 'Receipt';
}

function formatQuantity(value: unknown): string {
  const quantity = toNumber(value);

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return '';
  }

  return Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(2);
}

export default function TransactionDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [deleting, setDeleting] = useState(false);
  const [ocrExpanded, setOcrExpanded] = useState(false);

  const detailResource = useCachedResource(
    id ? cacheKeys.transactionDetail(id) : null,
    authenticated && id
      ? () => transactionsApi.get(authedRequest, id)
      : null,
    { enabled: authenticated && Boolean(id) }
  );

  const detail = detailResource.data;

  const handleDelete = useCallback(() => {
    if (!id || deleting) {
      return;
    }

    Alert.alert(
      'Delete receipt',
      'This will permanently remove this receipt and its items from your spending.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeleting(true);

              try {
                await transactionsApi.remove(authedRequest, id);

                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/transactions');
                }
              } catch (error) {
                Alert.alert(
                  "Couldn't delete receipt",
                  getApiErrorMessage(error)
                );
              } finally {
                setDeleting(false);
              }
            })();
          },
        },
      ]
    );
  }, [authedRequest, deleting, id, router]);

  const openEdit = useCallback(() => {
    if (!id) {
      return;
    }

    router.push({ pathname: '/transaction/edit/[id]', params: { id } });
  }, [id, router]);

  const ocrText = detail?.ocr_text?.trim() ?? '';
  const ocrLines = useMemo(
    () => (ocrText ? ocrText.split(/\r?\n/).filter((line) => line.trim()) : []),
    [ocrText]
  );
  const ocrPreview = useMemo(() => ocrLines.slice(0, 6).join('\n'), [ocrLines]);
  const ocrHasMore = ocrLines.length > 6;

  const notes = detail?.notes?.trim() ?? '';
  const description = detail?.description?.trim() ?? '';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Receipt Detail"
        fallbackHref="/transactions"
        bordered
        right={
          detail ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit receipt"
              onPress={openEdit}
              style={({ pressed }) => [
                styles.headerIconButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="pencil-outline"
                size={20}
                color={colors.deepNavy}
              />
            </Pressable>
          ) : undefined
        }
      />

      {!id ? (
        <EmptyState
          icon="receipt-outline"
          title="Receipt not found"
          message="This transaction link is missing an identifier."
          actionLabel="Back to transactions"
          onAction={() => router.replace('/transactions')}
        />
      ) : detailResource.loading && !detail ? (
        <LoadingState message="Loading receipt…" style={styles.loading} />
      ) : detailResource.error && !detail ? (
        <View style={styles.errorWrap}>
          <ErrorBanner variant="error" message={detailResource.error} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void detailResource.refresh();
            }}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.retryLabel}>Retry</Text>
          </Pressable>
        </View>
      ) : detail ? (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            {detailResource.error ? (
              <ErrorBanner variant="error" message={detailResource.error} />
            ) : null}

            <Card variant="low" padding={16} style={styles.summaryCard}>
              <View style={styles.summaryLeft}>
                <View style={styles.summaryIcon}>
                  <Ionicons
                    name={
                      detail.category_name
                        ? getCategoryIcon(detail.category_name)
                        : getMerchantIcon(detail.merchant_name)
                    }
                    size={24}
                    color={colors.white}
                  />
                </View>
                <View style={styles.summaryText}>
                  <Text style={styles.merchantName} numberOfLines={2}>
                    {detail.merchant_name ??
                      detail.description ??
                      'Unknown merchant'}
                  </Text>
                  <Text style={styles.summaryMeta} numberOfLines={1}>
                    {formatDateShort(detail.receipt_date)} •{' '}
                    {getSourceLabel(detail.source)}
                  </Text>
                </View>
              </View>

              <View style={styles.summaryRight}>
                <Text style={styles.totalAmount} numberOfLines={1}>
                  {formatMoney(detail.total, detail.currency_code)}
                </Text>
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryPillText} numberOfLines={1}>
                    {detail.category_name ?? 'Uncategorized'}
                  </Text>
                </View>
              </View>
            </Card>

            <Card variant="low" padding={16} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Extracted Items</Text>
                {detail.items.length > 0 ? (
                  <Text style={styles.itemCount}>
                    {detail.items.length}{' '}
                    {detail.items.length === 1 ? 'item' : 'items'}
                  </Text>
                ) : null}
              </View>

              {detail.items.length === 0 ? (
                <Text style={styles.noItemsText}>
                  No itemized products were saved for this receipt.
                </Text>
              ) : null}

              <View style={styles.itemsBox}>
                {detail.items.map((item) => {
                  const quantity = formatQuantity(item.quantity);
                  const unitPrice =
                    item.unit_price !== null && item.unit_price !== undefined
                      ? formatMoney(item.unit_price, detail.currency_code)
                      : null;
                  const detailParts: string[] = [];

                  if (quantity) {
                    detailParts.push(`${quantity}${item.unit ? ` ${item.unit}` : ''}`);
                  }

                  if (unitPrice) {
                    detailParts.push(`@ ${unitPrice}`);
                  }

                  detailParts.push(item.category_name ?? 'Uncategorized');

                  return (
                    <View key={item.id} style={styles.itemRow}>
                      <View style={styles.itemText}>
                        <Text style={styles.itemName} numberOfLines={2}>
                          {item.raw_name || item.normalized_name}
                        </Text>
                        <Text style={styles.itemDetail} numberOfLines={1}>
                          {detailParts.join(' • ')}
                        </Text>
                      </View>
                      <Text style={styles.itemAmount} numberOfLines={1}>
                        {formatMoney(item.line_total, detail.currency_code)}
                      </Text>
                    </View>
                  );
                })}

                {detail.items.length > 0 ? (
                  <View style={styles.itemsDivider} />
                ) : null}

                <View style={styles.totalsBlock}>
                  {detail.subtotal !== null && detail.subtotal !== undefined ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalRowLabel}>Subtotal</Text>
                      <Text style={styles.totalRowValue}>
                        {formatMoney(detail.subtotal, detail.currency_code)}
                      </Text>
                    </View>
                  ) : null}

                  {toNumber(detail.discount) !== 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalRowLabel}>Discount</Text>
                      <Text style={styles.totalRowValue}>
                        {toNumber(detail.discount) > 0
                          ? `-${formatMoney(detail.discount, detail.currency_code)}`
                          : formatMoney(detail.discount, detail.currency_code)}
                      </Text>
                    </View>
                  ) : null}

                  {detail.tax !== null && detail.tax !== undefined ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalRowLabel}>Tax</Text>
                      <Text style={styles.totalRowValue}>
                        {formatMoney(detail.tax, detail.currency_code)}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.grandTotalRow}>
                    <Text style={styles.grandTotalLabel}>Total Paid</Text>
                    <Text style={styles.grandTotalValue}>
                      {formatMoney(detail.total, detail.currency_code)}
                    </Text>
                  </View>
                </View>
              </View>
            </Card>

            {notes || description ? (
              <Card variant="low" padding={16} style={styles.section}>
                <Text style={styles.sectionTitle}>Notes</Text>
                {description ? (
                  <Text style={styles.noteText}>{description}</Text>
                ) : null}
                {notes ? <Text style={styles.noteText}>{notes}</Text> : null}
              </Card>
            ) : null}

            {ocrText ? (
              <Card variant="low" padding={16} style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Scanned Text</Text>
                  <Ionicons
                    name="document-text-outline"
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
                <View style={styles.ocrBox}>
                  <Text style={styles.ocrText}>
                    {ocrExpanded ? ocrText : ocrPreview}
                  </Text>
                </View>
                {ocrHasMore ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setOcrExpanded((value) => !value)}
                    style={({ pressed }) => [
                      styles.ocrToggle,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.ocrToggleLabel}>
                      {ocrExpanded ? 'Show less' : 'Show full text'}
                    </Text>
                    <Ionicons
                      name={ocrExpanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={colors.deepNavy}
                    />
                  </Pressable>
                ) : null}
              </Card>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.actionBar,
              { paddingBottom: Math.max(insets.bottom, 14) },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit receipt"
              disabled={deleting}
              onPress={openEdit}
              style={({ pressed }) => [
                styles.editButton,
                pressed && !deleting && styles.pressed,
                deleting && styles.disabled,
              ]}
            >
              <Ionicons
                name="pencil-outline"
                size={18}
                color={colors.deepNavy}
              />
              <Text style={styles.editButtonLabel}>Edit</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete receipt"
              accessibilityState={{ disabled: deleting, busy: deleting }}
              disabled={deleting}
              onPress={handleDelete}
              style={({ pressed }) => [
                styles.deleteButton,
                pressed && !deleting && styles.pressed,
                deleting && styles.disabled,
              ]}
            >
              <Ionicons
                name="trash-outline"
                size={18}
                color={colors.onErrorContainer}
              />
              <Text style={styles.deleteButtonLabel}>
                {deleting ? 'Deleting…' : 'Delete'}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <EmptyState
          icon="receipt-outline"
          title="Receipt not found"
          message="We couldn't find this transaction. It may have been deleted."
          actionLabel="Back to transactions"
          onAction={() => router.replace('/transactions')}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: {
    paddingTop: 48,
  },
  errorWrap: {
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 12,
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
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 16,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  summaryIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.deepNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryText: {
    flex: 1,
    gap: 2,
  },
  merchantName: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.15,
    color: colors.textPrimary,
  },
  summaryMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  summaryRight: {
    alignItems: 'flex-end',
    gap: 4,
    maxWidth: 132,
  },
  totalAmount: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.15,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  categoryPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryContainer,
    maxWidth: 132,
  },
  categoryPillText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.onPrimaryContainer,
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
  noItemsText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  itemsBox: {
    borderRadius: radius.md,
    backgroundColor: colors.white,
    padding: 12,
    gap: 10,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  itemDetail: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  itemAmount: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  itemsDivider: {
    height: 1,
    backgroundColor: colors.divider,
    marginTop: 2,
  },
  totalsBlock: {
    gap: 8,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  totalRowLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  totalRowValue: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  grandTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  grandTotalLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.deepNavy,
  },
  grandTotalValue: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.deepNavy,
    fontVariant: ['tabular-nums'],
  },
  noteText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  ocrBox: {
    borderRadius: radius.md,
    backgroundColor: colors.white,
    padding: 12,
  },
  ocrText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  ocrToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 2,
  },
  ocrToggleLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
  },
  actionBar: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  editButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.softBlueGrey,
  },
  editButtonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.deepNavy,
  },
  deleteButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.errorContainer,
  },
  deleteButtonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.onErrorContainer,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.7,
  },
});
