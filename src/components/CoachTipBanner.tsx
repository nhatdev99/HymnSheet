import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, hapticLight, radii, spacing, typeScale, useAppTheme } from '../ui';

/**
 * Lightweight one-time contextual coach tip banner.
 * Dismissed permanently per tipId in AsyncStorage.
 */
export function CoachTipBanner({
  tipId,
  text,
}: {
  tipId: string;
  text: string;
}) {
  const { colors } = useAppTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(`hymnsheet:tip:${tipId}`)
      .then(seen => {
        if (active && !seen) setVisible(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tipId]);

  if (!visible) return null;

  function dismiss() {
    hapticLight();
    setVisible(false);
    AsyncStorage.setItem(`hymnsheet:tip:${tipId}`, '1').catch(() => {});
  }

  return (
    <View style={[styles.banner, { backgroundColor: colors.tintSoft }]}>
      <AppIcon name="info" size={16} color={colors.tint} />
      <Text style={[styles.text, { color: colors.label }]} numberOfLines={2}>
        {text}
      </Text>
      <Pressable
        onPress={dismiss}
        hitSlop={10}
        style={styles.closeBtn}
        accessibilityRole="button"
        accessibilityLabel="Ẩn gợi ý"
      >
        <AppIcon name="close" size={15} color={colors.secondaryLabel} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: radii.button,
  },
  text: {
    ...typeScale.footnote,
    flex: 1,
  },
  closeBtn: {
    padding: 4,
  },
});
