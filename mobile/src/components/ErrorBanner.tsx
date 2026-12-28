import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/AppText';
import { Ionicons } from '@expo/vector-icons';

import { colors, fonts, radius } from '@/constants/theme';

type BannerVariant = 'error' | 'success' | 'info';

interface ErrorBannerProps {
  message: string;
  variant?: BannerVariant;
}

const VARIANT_STYLES: Record<
  BannerVariant,
  { backgroundColor: string; color: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  error: {
    backgroundColor: colors.errorContainer,
    color: colors.onErrorContainer,
    icon: 'alert-circle-outline',
  },
  success: {
    backgroundColor: colors.successContainer,
    color: colors.onSuccessContainer,
    icon: 'checkmark-circle-outline',
  },
  info: {
    backgroundColor: colors.softBlueGrey,
    color: colors.deepNavy,
    icon: 'information-circle-outline',
  },
};

export function ErrorBanner({
  message,
  variant = 'error',
}: ErrorBannerProps) {
  const palette = VARIANT_STYLES[variant];

  return (
    <View
      accessibilityRole={variant === 'error' ? 'alert' : 'text'}
      style={[styles.container, { backgroundColor: palette.backgroundColor }]}
    >
      <Ionicons name={palette.icon} size={18} color={palette.color} />
      <Text style={[styles.message, { color: palette.color }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  message: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 19,
  },
});
