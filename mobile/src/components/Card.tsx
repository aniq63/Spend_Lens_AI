import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius } from '@/constants/theme';

export type CardVariant =
  | 'low'
  | 'container'
  | 'white'
  | 'navy'
  | 'cream'
  | 'warning'
  | 'primaryContainer'
  | 'success';

const VARIANT_BACKGROUNDS: Record<CardVariant, string> = {
  low: colors.softBlueGrey,
  container: colors.surfaceContainer,
  white: colors.white,
  navy: colors.deepNavy,
  cream: colors.secondaryContainer,
  warning: colors.warningContainer,
  primaryContainer: colors.primaryContainer,
  success: colors.successContainer,
};

interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = 'low',
  padding = 16,
  style,
}: CardProps) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: VARIANT_BACKGROUNDS[variant], padding },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
  },
});
