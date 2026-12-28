import React, { forwardRef } from 'react';
import {
  StyleSheet,
  TextInput as RNTextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
} from 'react-native';

import { scaleTextMetric, useAppFontScale } from '@/utils/accessibility';

const DEFAULT_FONT_SIZE = 14;

export const AppTextInput = forwardRef<TextInputInstance, TextInputProps>(
  function AppTextInput({ style, ...rest }, ref) {
    const scale = useAppFontScale();
    const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
    const fontSize =
      typeof flat.fontSize === 'number' ? flat.fontSize : DEFAULT_FONT_SIZE;
    const lineHeight =
      typeof flat.lineHeight === 'number' ? flat.lineHeight : undefined;

    return (
      <RNTextInput
        ref={ref}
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
);

export { AppTextInput as TextInput };
