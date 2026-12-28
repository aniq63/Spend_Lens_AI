import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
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
} from '@/utils/receipt';
import type { PickedReceiptImage } from '@/types/receipt';

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export default function ReceiptCameraScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const authenticated = status === 'authenticated';
  const { authedRequest } = useAuth();
  const { setDraft } = useReceiptDraft();

  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const promptedRef = useRef(false);
  const deniedAlertShownRef = useRef(false);

  const permissionBlocked =
    permissionDenied ||
    (permission !== null && !permission.granted && !permission.canAskAgain);

  useEffect(() => {
    if (
      !permission ||
      permission.granted ||
      !permission.canAskAgain ||
      promptedRef.current
    ) {
      return;
    }

    promptedRef.current = true;
    void requestPermission().then((result) => {
      if (!result.granted) {
        setPermissionDenied(true);
      }
    });
  }, [permission, requestPermission]);

  const handleClose = useCallback(() => {
    if (busy) {
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [busy, router]);

  const scanImage = useCallback(
    async (image: PickedReceiptImage) => {
      const response = await receiptsApi.scan(authedRequest, image);
      setDraft(createDraftFromScan(response, image));
      router.replace('/receipt-review');
    },
    [authedRequest, router, setDraft]
  );

  const handleCapture = useCallback(async () => {
    if (busy || !authenticated || !permission?.granted) {
      return;
    }

    if (!cameraRef.current) {
      setError('The camera is still starting. Please try again in a moment.');
      return;
    }

    setError(null);
    setBusy(true);

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
      });

      if (!photo?.uri) {
        throw new Error('The camera did not return a photo. Please try again.');
      }

      const image = buildPickedReceiptImage({
        uri: photo.uri,
        fileName: `receipt-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
      });

      await scanImage(image);
    } catch (captureError) {
      setError(getApiErrorMessage(captureError));
      setBusy(false);
    }
  }, [authenticated, busy, permission, scanImage]);

  const handleGallery = useCallback(async () => {
    if (busy || !authenticated) {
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
      Alert.alert('Could not open gallery', getApiErrorMessage(pickerError));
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

    setBusy(true);

    try {
      await scanImage(image);
    } catch (scanError) {
      setError(getApiErrorMessage(scanError));
      setBusy(false);
    }
  }, [authenticated, busy, scanImage]);

  useEffect(() => {
    if (!permissionBlocked || deniedAlertShownRef.current) {
      return;
    }

    deniedAlertShownRef.current = true;

    if (permission?.canAskAgain) {
      Alert.alert(
        'Camera access needed',
        'Allow camera access to photograph receipts, or choose a receipt photo from your gallery.',
        [
          { text: 'Not now', style: 'cancel' },
          {
            text: 'Gallery',
            onPress: () => {
              void handleGallery();
            },
          },
          {
            text: 'Allow',
            onPress: () => {
              deniedAlertShownRef.current = false;
              void requestPermission().then((result) => {
                if (!result.granted) {
                  setPermissionDenied(true);
                }
              });
            },
          },
        ]
      );
      return;
    }

    Alert.alert(
      'Camera access is off',
      'Enable camera access in Android Settings to scan receipts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Open Settings',
          onPress: () => {
            void Linking.openSettings();
          },
        },
      ]
    );
  }, [handleGallery, permission, permissionBlocked, requestPermission]);

  const header = (
    <View
      style={[
        styles.header,
        { paddingTop: Math.max(insets.top, 12) + 8 },
      ]}
    >
      <IconButton
        icon="close"
        onPress={handleClose}
        accessibilityLabel="Close camera"
        size={40}
        iconSize={22}
        backgroundColor={colors.glassDark}
        iconColor={colors.white}
        disabled={busy}
      />

      <View style={styles.scannerPill}>
        <Text style={styles.scannerPillText}>Receipt Scanner</Text>
      </View>

      <IconButton
        icon={flashOn ? 'flash' : 'flash-off'}
        onPress={() => setFlashOn((current) => !current)}
        accessibilityLabel={flashOn ? 'Turn flash off' : 'Turn flash on'}
        size={40}
        iconSize={22}
        backgroundColor={colors.glassDark}
        iconColor={flashOn ? colors.warmGold : colors.white}
        disabled={busy || !permission?.granted}
      />
    </View>
  );

  if (!permission) {
    return (
      <View style={styles.permissionRoot}>
        <StatusBar style="light" />
        {header}
        <View style={styles.permissionBody}>
          <ActivityIndicator color={colors.warmGold} />
          <Text style={styles.permissionText}>Preparing camera…</Text>
        </View>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.permissionRoot}>
        <StatusBar style="light" />
        {header}

        <View style={styles.permissionBody}>
          {permissionBlocked ? (
            <>
              <View style={styles.permissionIcon}>
                <Ionicons
                  name="camera-outline"
                  size={34}
                  color={colors.warmGold}
                />
              </View>
              <Text style={styles.permissionTitle}>Camera access needed</Text>
              <Text style={styles.permissionText}>
                Allow camera access to photograph receipts, or choose a receipt
                photo from your gallery.
              </Text>

              {error ? (
                <View style={styles.permissionBanner}>
                  <ErrorBanner variant="error" message={error} />
                </View>
              ) : null}

              {permission.canAskAgain ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void requestPermission().then((result) => {
                      if (!result.granted) {
                        setPermissionDenied(true);
                      }
                    });
                  }}
                  style={({ pressed }) => [
                    styles.goldButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="camera"
                    size={18}
                    color={colors.textPrimary}
                  />
                  <Text style={styles.goldButtonLabel}>Allow Camera</Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                  style={({ pressed }) => [
                    styles.goldButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="settings-outline"
                    size={18}
                    color={colors.textPrimary}
                  />
                  <Text style={styles.goldButtonLabel}>Open Settings</Text>
                </Pressable>
              )}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void handleGallery();
                }}
                style={({ pressed }) => [
                  styles.outlineButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="images-outline"
                  size={18}
                  color={colors.white}
                />
                <Text style={styles.outlineButtonLabel}>
                  Choose from Gallery
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.warmGold} />
              <Text style={styles.permissionText}>
                Requesting camera permission…
              </Text>
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        flash={flashOn ? 'on' : 'off'}
        enableTorch={flashOn}
        onCameraReady={() => setCameraReady(true)}
      />

      <View pointerEvents="none" style={styles.dimOverlay} />

      {header}

      <View style={styles.frameArea}>
        <View style={styles.frame}>
          <View style={[styles.reticle, styles.reticleTopLeft]} />
          <View style={[styles.reticle, styles.reticleTopRight]} />
          <View style={[styles.reticle, styles.reticleBottomLeft]} />
          <View style={[styles.reticle, styles.reticleBottomRight]} />

          <View style={styles.frameHint}>
            <Text style={styles.frameHintText}>
              Align receipt inside frame
            </Text>
          </View>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <ErrorBanner variant="error" message={error} />
        </View>
      ) : null}

      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom, 16) + 16 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose receipt photo from gallery"
          onPress={() => {
            void handleGallery();
          }}
          disabled={busy}
          style={({ pressed }) => [
            styles.footerAction,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.footerTile}>
            <Ionicons name="images" size={22} color={colors.white} />
          </View>
          <Text style={styles.footerLabel}>Gallery</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Capture receipt photo"
          accessibilityState={{ disabled: busy || !cameraReady }}
          onPress={() => {
            void handleCapture();
          }}
          disabled={busy || !cameraReady}
          style={({ pressed }) => [
            styles.shutterOuter,
            busy || !cameraReady ? styles.shutterDisabled : null,
            pressed && styles.shutterPressed,
          ]}
        >
          <View style={styles.shutterInner}>
            <Ionicons name="camera" size={28} color={colors.textPrimary} />
          </View>
        </Pressable>

        <View style={styles.footerAction}>
          <View style={styles.footerTile}>
            <Ionicons name="sparkles" size={22} color={colors.white} />
          </View>
          <Text style={styles.footerLabel}>Auto-Crop</Text>
        </View>
      </View>

      {busy ? (
        <View style={styles.busyOverlay}>
          <ActivityIndicator size="large" color={colors.warmGold} />
          <Text style={styles.busyTitle}>Reading your receipt…</Text>
          <Text style={styles.busyText}>
            Extracting items, tax and total with AI. This can take up to a
            minute.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const WHITE_50 = 'rgba(255, 255, 255, 0.5)';
const WHITE_30 = 'rgba(255, 255, 255, 0.3)';
const DARK_75 = 'rgba(22, 28, 34, 0.75)';
const DARK_70 = 'rgba(22, 28, 34, 0.7)';
const DARK_85 = 'rgba(22, 28, 34, 0.88)';

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.textPrimary,
  },
  permissionRoot: {
    flex: 1,
    backgroundColor: colors.textPrimary,
  },
  dimOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlaySoft,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  scannerPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.glassDark,
  },
  scannerPillText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.white,
  },
  frameArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  frame: {
    width: '100%',
    maxWidth: 280,
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: WHITE_50,
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: 16,
  },
  reticle: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: colors.warmGold,
  },
  reticleTopLeft: {
    top: -2,
    left: -2,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: radius.lg,
  },
  reticleTopRight: {
    top: -2,
    right: -2,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: radius.lg,
  },
  reticleBottomLeft: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: radius.lg,
  },
  reticleBottomRight: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: radius.lg,
  },
  frameHint: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: DARK_75,
  },
  frameHintText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.white,
  },
  errorBanner: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 156,
    zIndex: 12,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    backgroundColor: DARK_70,
  },
  footerAction: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    width: 64,
  },
  footerTile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.glassDark,
    borderWidth: 1,
    borderColor: WHITE_30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.white,
  },
  shutterOuter: {
    width: 80,
    height: 80,
    borderRadius: radius.pill,
    borderWidth: 4,
    borderColor: colors.white,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    flex: 1,
    alignSelf: 'stretch',
    borderRadius: radius.pill,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterDisabled: {
    opacity: 0.5,
  },
  shutterPressed: {
    opacity: 0.8,
  },
  pressed: {
    opacity: 0.75,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    backgroundColor: DARK_85,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    gap: 12,
  },
  busyTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.white,
    textAlign: 'center',
  },
  busyText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'center',
  },
  permissionBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  permissionIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.glassDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  permissionTitle: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 28,
    color: colors.white,
    textAlign: 'center',
  },
  permissionText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(255, 255, 255, 0.75)',
    textAlign: 'center',
  },
  permissionBanner: {
    alignSelf: 'stretch',
  },
  goldButton: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    backgroundColor: colors.warmGold,
  },
  goldButtonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  outlineButton: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    backgroundColor: colors.glassDark,
    borderWidth: 1,
    borderColor: WHITE_30,
  },
  outlineButtonLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.white,
  },
});
