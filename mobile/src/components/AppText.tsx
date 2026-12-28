import React from 'react';
import {
  StyleSheet,
  Text as RNText,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { scaleTextMetric, useAppFontScale } from '@/utils/accessibility';

const DEFAULT_FONT_SIZE = 14;

export function AppText({ style, ...rest }: TextProps) {
  const scale = useAppFontScale();
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const fontSize =
    typeof flat.fontSize === 'number' ? flat.fontSize : DEFAULT_FONT_SIZE;
  const lineHeight =
    typeof flat.lineHeight === 'number' ? flat.lineHeight : undefined;

  return (
    <RNText
      {...rest}
      allowFontScaling={false}
      style={[
        style,
        {
          fontSize: scaleTextMetric(fontSize, scale),
          ...(lineHeight !== undefined
            ? { lineHeight: scaleTextMetric(lineHeight, scale) }
            : null),
        },
      ]}
    />
  );
}

export { AppText as Text };
