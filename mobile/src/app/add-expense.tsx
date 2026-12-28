import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { ErrorBanner } from '@/components/ErrorBanner';
import { IconButton } from '@/components/IconButton';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useReceiptDraft } from '@/context/ReceiptDraftContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { getApiErrorMessage } from '@/services/api';
import { receiptsApi } from '@/services/receipts';
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  buildPickedReceiptImage,
  createDraftFromScan,
  createManualDraft,
} from '@/utils/receipt';
import { useAppFontScale } from '@/utils/accessibility';

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export default function AddExpenseScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const fontScale = useAppFontScale();
  const status = useAuthGuard();
  const authenticated = status === 'authenticated';
  const { authedRequest } = useAuth();
  const { setDraft } = useReceiptDraft();

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = useCallback(() => {
    if (scanning) {
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [router, scanning]);

  const handleTakePhoto = useCallback(() => {
    if (scanning) {
      return;
    }

    router.replace('/receipt-camera');
  }, [router, scanning]);

  const handleEnterManually = useCallback(() => {
    if (scanning) {
      return;
    }

    setDraft(createManualDraft());
    router.replace('/receipt-review');
  }, [router, scanning, setDraft]);

  const handleUploadFromGallery = useCallback(async () => {
    if (scanning || !authenticated) {
      return;
    }

    setError(null);

    let asset: ImagePicker.ImagePickerAsset | null = null;

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      asset = result.assets[0];
    } catch (pickerError) {
      Alert.alert(
        'Could not open gallery',
        getApiErrorMessage(pickerError)
      );
      return;
    }

    if (!asset) {
      return;
    }

    const mimeType = (asset.mimeType ?? '').toLowerCase();

    if (
      mimeType &&
      !(ALLOWED_RECEIPT_MIME_TYPES as readonly string[]).includes(mimeType)
    ) {
      setError('Choose a JPEG, PNG, or WebP image of your receipt.');
      return;
    }

    const image = buildPickedReceiptImage({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      fileSize: asset.fileSize,
    });

    if (image.fileSize && image.fileSize > MAX_RECEIPT_BYTES) {
      setError('Receipt image must be 10 MB or smaller.');
      return;
    }

    setScanning(true);

    try {
      const response = await receiptsApi.scan(authedRequest, image);
      setDraft(createDraftFromScan(response, image));
      router.replace('/receipt-review');
    } catch (scanError) {
      setError(getApiErrorMessage(scanError));
    } finally {
      setScanning(false);
    }
  }, [authenticated, authedRequest, router, scanning, setDraft]);

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityLabel="Close Add Expense"
        onPress={handleClose}
        style={styles.backdrop}
      />

      <View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { maxHeight: Math.round(height * 0.92) },
        ]}
      >
        <View style={styles.handle} />

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.sheetContent,
            {
              paddingBottom:
                Math.max(insets.bottom, 16) +
                12 +
                Math.round((fontScale - 1) * 20),
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Add Expense</Text>
              <Text style={styles.subtitle}>
                Scan a receipt or enter details manually
              </Text>
            </View>
            <IconButton
              icon="close"
              onPress={handleClose}
              accessibilityLabel="Close Add Expense"
              size={40}
              iconSize={22}
              backgroundColor={colors.softBlueGrey}
              disabled={scanning}
            />
          </View>

          {error ? <ErrorBanner variant="error" message={error} /> : null}

          {scanning ? (
          <View style={styles.scanningCard}>
            <ActivityIndicator color={colors.deepNavy} />
            <Text style={styles.scanningTitle}>Scanning receipt…</Text>
            <Text style={styles.scanningText}>
              Extracting items, tax and total with AI. This can take up to a
              minute.
            </Text>
          </View>
        ) : (
          <View style={styles.options}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take Receipt Photo"
              onPress={handleTakePhoto}
              style={({ pressed }) => [
                styles.option,
                styles.optionPrimary,
                pressed && styles.optionPrimaryPressed,
              ]}
            >
              <View style={styles.optionLeft}>
                <View
                  style={[styles.optionIcon, styles.optionIconPrimary]}
                >
                  <Ionicons
                    name="camera"
                    size={24}
                    color={colors.textPrimary}
                  />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionTitlePrimary}>
                    Take Receipt Photo
                  </Text>
                  <Text style={styles.optionSubtitlePrimary}>
                    Instant AI scan of items, tax &amp; total
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.white} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upload from Gallery"
              onPress={() => {
                void handleUploadFromGallery();
              }}
              style={({ pressed }) => [
                styles.option,
                styles.optionSecondary,
                pressed && styles.optionSecondaryPressed,
              ]}
            >
              <View style={styles.optionLeft}>
                <View
                  style={[styles.optionIcon, styles.optionIconSecondary]}
                >
                  <Ionicons
                    name="images"
                    size={22}
                    color={colors.deepNavy}
                  />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionTitle}>
                    Upload from Gallery
                  </Text>
                  <Text style={styles.optionSubtitle}>
                    Import a saved receipt photo or screenshot
                  </Text>
                </View>
              </View>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={colors.outlineStrong}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enter Manually"
              onPress={handleEnterManually}
              style={({ pressed }) => [
                styles.option,
                styles.optionSecondary,
                pressed && styles.optionSecondaryPressed,
              ]}
            >
              <View style={styles.optionLeft}>
                <View
                  style={[styles.optionIcon, styles.optionIconSecondary]}
                >
                  <Ionicons
                    name="create-outline"
                    size={22}
                    color={colors.deepNavy}
                  />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionTitle}>Enter Manually</Text>
                  <Text style={styles.optionSubtitle}>
                    Type merchant, category, and amount
                  </Text>
                </View>
              </View>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={colors.outlineStrong}
              />
            </Pressable>

          </View>
        )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  sheetContent: {
    gap: 16,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outline,
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.15,
    color: colors.deepNavy,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  options: {
    gap: 10,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 72,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
  },
  optionPrimary: {
    backgroundColor: colors.deepNavy,
  },
  optionPrimaryPressed: {
    backgroundColor: colors.deepNavyPressed,
  },
  optionSecondary: {
    backgroundColor: colors.softBlueGrey,
  },
  optionSecondaryPressed: {
    backgroundColor: colors.surfaceContainer,
  },
  optionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconPrimary: {
    backgroundColor: colors.warmGold,
  },
  optionIconSecondary: {
    backgroundColor: colors.white,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
  optionTitlePrimary: {
    fontFamily: fonts.heading,
    fontSize: 16,
    lineHeight: 22,
    color: colors.white,
  },
  optionSubtitlePrimary: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.primaryContainer,
  },
  optionTitle: {
    fontFamily: fonts.heading,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  optionSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  scanningCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  scanningTitle: {
    fontFamily: fonts.heading,
    fontSize: 16,
    lineHeight: 22,
    color: colors.deepNavy,
  },
  scanningText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
