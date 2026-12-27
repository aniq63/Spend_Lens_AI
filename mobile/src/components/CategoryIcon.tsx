import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '@/constants/theme';
import { getCategoryIcon } from '@/utils/categories';

interface CategoryIconProps {
  name?: string | null;
  icon?: string | null;
  size?: number;
  backgroundColor?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

export function CategoryIcon({
  name,
  icon,
  size = 40,
  backgroundColor = colors.softBlueGrey,
  color = colors.deepNavy,
  style,
}: CategoryIconProps) {
  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor,
        },
        style,
      ]}
    >
      <Ionicons
        name={getCategoryIcon(name, icon)}
        size={Math.round(size * 0.5)}
        color={color}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
