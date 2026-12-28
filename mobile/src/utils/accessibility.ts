import { PixelRatio, useWindowDimensions } from 'react-native';

export const MIN_FONT_SCALE = 1.08;
export const MAX_FONT_SCALE = 1.6;

export function clampFontScale(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return MIN_FONT_SCALE;
  }

  return Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, value));
}

export function getDeviceFontScale(): number {
  return clampFontScale(PixelRatio.getFontScale());
}

export function useAppFontScale(): number {
  const { fontScale } = useWindowDimensions();
  return clampFontScale(fontScale || PixelRatio.getFontScale());
}

export function scaleTextMetric(value: number, scale: number): number {
  return Math.round(value * scale * 10) / 10;
}
