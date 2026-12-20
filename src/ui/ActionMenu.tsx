import React from 'react';
import {
  ActionSheetIOS,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Sheet } from './Sheet';
import { useAppTheme } from './ThemeContext';
import { AppIcon, AppIconName } from './Icon';
import { hapticSelect } from './haptics';
import { radii, spacing, TOUCH_MIN, typeScale } from './tokens';

export type ActionMenuItem = {
  id: string;
  label: string;
  subtitle?: string;
  icon?: AppIconName;
  destructive?: boolean;
  onPress: () => void;
};

/**
 * Helper to trigger native ActionSheetIOS on iOS when appropriate,
 * or render a clean Apple Sheet menu on all platforms.
 */
export function showNativeActionSheet(
  title: string | undefined,
  items: ActionMenuItem[],
): boolean {
  if (Platform.OS !== 'ios') return false;
  const options = [...items.map(i => i.label), 'Hủy'];
  const cancelButtonIndex = options.length - 1;
  const destructiveIndex = items.findIndex(i => i.destructive);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      options,
      cancelButtonIndex,
      destructiveButtonIndex: destructiveIndex >= 0 ? destructiveIndex : undefined,
    },
    idx => {
      if (idx >= 0 && idx < items.length) {
        items[idx].onPress();
      }
    },
  );
  return true;
}

export function ActionMenuSheet({
  visible,
  onClose,
  title,
  subtitle,
  items,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  items: ActionMenuItem[];
}) {
  const { colors } = useAppTheme();

  return (
    <Sheet visible={visible} onClose={onClose} title={title} subtitle={subtitle} doneLabel="Đóng">
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const color = item.destructive ? colors.danger : colors.label;
          const iconColor = item.destructive ? colors.danger : colors.tint;
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                hapticSelect();
                onClose();
                item.onPress();
              }}
              style={({ pressed }) => [
                styles.row,
                !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
                pressed && { backgroundColor: colors.fillSecondary },
              ]}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              {item.icon ? (
                <View style={[styles.iconWrap, { backgroundColor: item.destructive ? colors.dangerSoft : colors.tintSoft }]}>
                  <AppIcon name={item.icon} size={18} color={iconColor} />
                </View>
              ) : null}
              <View style={styles.textCol}>
                <Text style={[styles.label, { color }]}>{item.label}</Text>
                {item.subtitle ? (
                  <Text style={[styles.sub, { color: colors.secondaryLabel }]}>{item.subtitle}</Text>
                ) : null}
              </View>
              {!item.destructive && (
                <AppIcon name="chevronRight" size={15} color={colors.tertiaryLabel} />
              )}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  row: {
    minHeight: TOUCH_MIN + 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  label: {
    ...typeScale.body,
  },
  sub: {
    ...typeScale.footnote,
  },
});
