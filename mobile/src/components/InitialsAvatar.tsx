import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/AppText';

import { avatarPalette, colors, fonts } from '@/constants/theme';
import { getInitials } from '@/utils/format';

interface InitialsAvatarProps {
  name?: string | null;
  size?: number;
  colorIndex?: number;
  backgroundColor?: string;
  textColor?: string;
}

function hashName(value: string): number {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 100000;
  }

  return hash;
}

export function InitialsAvatar({
  name,
  size = 36,
  colorIndex,
  backgroundColor,
  textColor = colors.white,
}: InitialsAvatarProps) {
  const displayName = name?.trim() || 'SpendLens';
  const paletteIndex =
    colorIndex !== undefined
      ? colorIndex % avatarPalette.length
      : hashName(displayName) % avatarPalette.length;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: backgroundColor ?? avatarPalette[paletteIndex],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={[
          styles.text,
          { color: textColor, fontSize: Math.round(size * 0.36) },
        ]}
      >
        {getInitials(displayName, 'SL')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  text: {
    fontFamily: fonts.bodySemiBold,
    letterSpacing: 0.2,
  },
});
