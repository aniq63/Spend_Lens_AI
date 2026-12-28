import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/AppText';
import { Ionicons } from '@expo/vector-icons';

import { colors, fonts, radius } from '@/constants/theme';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  size?: 'sm' | 'md';
  emphasis?: 'primary' | 'gold';
}

export function Chip({
  label,
  selected = false,
  onPress,
  icon,
  rightIcon,
  disabled = false,
  size = 'md',
  emphasis = 'primary',
}: ChipProps) {
  const isSmall = size === 'sm';
  const selectedBackground =
    emphasis === 'gold' ? colors.warmGold : colors.deepNavy;
  const selectedText =
    emphasis === 'gold' ? colors.textPrimary : colors.white;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        isSmall ? styles.chipSmall : styles.chipMedium,
        {
          backgroundColor: selected ? selectedBackground : colors.softBlueGrey,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={isSmall ? 14 : 16}
          color={selected ? selectedText : colors.deepNavy}
        />
      ) : null}
      <Text
        style={[
          isSmall ? styles.labelSmall : styles.labelMedium,
          { color: selected ? selectedText : colors.textSecondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {rightIcon ? (
        <View style={styles.rightIcon}>
          <Ionicons
            name={rightIcon}
            size={isSmall ? 14 : 16}
            color={selected ? selectedText : colors.textSecondary}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    gap: 4,
  },
  chipSmall: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  chipMedium: {
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  labelSmall: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
  },
  labelMedium: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
  rightIcon: {
    marginLeft: 1,
  },
});
