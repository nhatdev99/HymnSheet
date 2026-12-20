import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import {
  hapticSelect,
  MAX_FONT_SCALE_CHROME,
  radii,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

export type ButtonProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  tone?: 'gold' | 'primary' | 'ghost';
  accessibilityLabel?: string;
  danger?: boolean;
  compact?: boolean;
  disabled?: boolean;
};

export function Button({
  label,
  onPress,
  selected,
  tone,
  danger,
  compact,
  disabled,
  accessibilityLabel,
}: ButtonProps) {
  const { colors } = useAppTheme();

  const bg =
    tone === 'ghost'
      ? 'transparent'
      : tone === 'primary'
        ? colors.tint
        : tone === 'gold'
          ? colors.warningSoft
          : selected
            ? colors.tintSoft
            : danger
              ? colors.dangerSoft
              : colors.fillSecondary;

  const borderColor =
    tone === 'ghost'
      ? 'transparent'
      : tone === 'primary' || selected
        ? colors.tint
        : danger
          ? colors.danger
          : colors.separator;

  const fg =
    tone === 'primary'
      ? colors.onTint
      : danger
        ? colors.danger
        : selected || tone === 'ghost'
          ? colors.tint
          : colors.label;

  return (
    <Pressable
      disabled={disabled}
      hitSlop={compact ? 4 : 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...(selected === undefined ? {} : { selected }),
        ...(disabled ? { disabled: true } : {}),
      }}
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        { backgroundColor: bg, borderColor },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          compact && styles.compactText,
          { color: fg },
        ]}
        maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.button,
    borderWidth: StyleSheet.hairlineWidth,
  },
  compact: {
    minHeight: 38,
    minWidth: 38,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  buttonText: {
    ...typeScale.subheadline,
    fontWeight: '600',
  },
  compactText: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.72,
  },
});
