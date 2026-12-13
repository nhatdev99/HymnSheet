import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { fonts, palette as p } from '../theme';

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
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...(selected === undefined ? {} : { selected }),
        ...(disabled ? { disabled: true } : {}),
      }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        tone === 'ghost' && styles.buttonGhost,
        selected && styles.buttonActive,
        tone === 'gold' && styles.buttonGold,
        tone === 'primary' && styles.buttonPrimary,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          compact && styles.compactText,
          selected && styles.buttonTextActive,
          tone === 'primary' && styles.buttonTextPrimary,
          danger && styles.danger,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 40,
    minWidth: 40,
    paddingHorizontal: 11,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.paper,
  },
  compact: {
    minHeight: 34,
    minWidth: 34,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  buttonActive: {
    borderColor: p.accent,
    backgroundColor: p.accentSoft,
  },
  buttonPrimary: {
    borderColor: p.accent,
    backgroundColor: p.accent,
  },
  buttonGold: {
    borderColor: p.gold,
    backgroundColor: p.gold,
    paddingHorizontal: 16,
  },
  buttonGhost: {
    borderColor: 'transparent',
    backgroundColor: 'transparent',
  },
  buttonText: {
    color: p.ink,
    fontSize: 13,
    fontFamily: fonts.strong,
    lineHeight: 19,
  },
  compactText: {
    fontSize: 12,
    lineHeight: 17,
  },
  buttonTextActive: {
    color: p.accent,
  },
  buttonTextPrimary: {
    color: '#ffffff',
  },
  danger: {
    color: p.danger,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
});
