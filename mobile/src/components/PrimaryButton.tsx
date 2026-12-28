import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';

import { colors, fonts, radius } from '@/constants/theme';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'outline';
}

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;
  const isOutline = variant === 'outline';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={() => {
        if (!isDisabled) {
          onPress();
        }
      }}
      style={({ pressed }) => [
        styles.button,
        isOutline ? styles.buttonOutline : styles.buttonPrimary,
        pressed && !isDisabled
          ? isOutline
            ? styles.pressedOutline
            : styles.pressedPrimary
          : null,
        isDisabled ? styles.buttonDisabled : null,
      ]}
    >
      {loading ? (
        <View style={styles.content}>
          <ActivityIndicator
            size="small"
            color={isOutline ? colors.deepNavy : colors.white}
          />
          <Text style={[styles.label, isOutline && styles.labelOutline]}>
            {label}
          </Text>
        </View>
      ) : (
        <Text style={[styles.label, isOutline && styles.labelOutline]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: '100%',
    minHeight: 48,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: {
    backgroundColor: colors.deepNavy,
    shadowColor: colors.deepNavy,
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  buttonOutline: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.deepNavy,
  },
  pressedPrimary: {
    backgroundColor: colors.deepNavyPressed,
  },
  pressedOutline: {
    backgroundColor: colors.softBlueGrey,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.white,
  },
  labelOutline: {
    color: colors.deepNavy,
  },
});
