import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { FormField, type FormFieldProps } from '@/components/FormField';
import { colors } from '@/constants/theme';

type PasswordFieldProps = Omit<
  FormFieldProps,
  'iconName' | 'rightAccessory' | 'secureTextEntry'
>;

export function PasswordField({ label, ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <FormField
      {...props}
      label={label}
      iconName="lock-closed-outline"
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      rightAccessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((current) => !current)}
          hitSlop={10}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
        >
          <Ionicons
            name={visible ? 'eye-outline' : 'eye-off-outline'}
            size={18}
            color={colors.outlineStrong}
          />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
