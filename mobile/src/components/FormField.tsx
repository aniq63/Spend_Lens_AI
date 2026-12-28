import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { Text } from '@/components/AppText';
import { TextInput } from '@/components/AppTextInput';
import { Ionicons } from '@expo/vector-icons';

import { colors, fonts, radius } from '@/constants/theme';

export interface FormFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  iconName?: keyof typeof Ionicons.glyphMap;
  rightAccessory?: React.ReactNode;
  labelAccessory?: React.ReactNode;
  inputRef?: React.Ref<TextInputInstance>;
}

export function FormField({
  label,
  error,
  iconName,
  rightAccessory,
  labelAccessory,
  inputRef,
  onFocus,
  onBlur,
  ...inputProps
}: FormFieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {labelAccessory}
      </View>

      <View
        style={[
          styles.inputWrapper,
          focused && styles.inputWrapperFocused,
          error ? styles.inputWrapperError : null,
        ]}
      >
        {iconName ? (
          <Ionicons
            name={iconName}
            size={18}
            color={focused ? colors.deepNavy : colors.outlineStrong}
            style={styles.icon}
          />
        ) : null}

        <TextInput
          ref={inputRef}
          {...inputProps}
          style={[styles.input, error ? styles.inputErrorText : null]}
          placeholderTextColor={colors.outline}
          selectionColor={colors.deepNavy}
          cursorColor={colors.deepNavy}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />

        {rightAccessory ? (
          <View style={styles.rightAccessory}>{rightAccessory}</View>
        ) : null}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  inputWrapperFocused: {
    borderColor: colors.deepNavy,
  },
  inputWrapperError: {
    borderColor: colors.error,
  },
  icon: {
    marginLeft: 14,
  },
  input: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  inputErrorText: {
    color: colors.textPrimary,
  },
  rightAccessory: {
    paddingRight: 6,
  },
  errorText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.error,
  },
});
