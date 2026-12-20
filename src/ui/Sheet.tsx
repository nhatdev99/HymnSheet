import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from './ThemeContext';
import { MAX_FONT_SCALE_CHROME, radii, spacing, TOUCH_MIN, typeScale } from './tokens';
import { hapticLight } from './haptics';

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Optional leading action (e.g. "Hủy") */
  leadingLabel?: string;
  onLeadingPress?: () => void;
  /** Trailing action label, defaults to "Xong" */
  doneLabel?: string;
  /** If true, renders body inside a ScrollView (default true) */
  scrollable?: boolean;
  /** Max height percentage of viewport (default 0.88) */
  maxHeightPct?: `${number}%`;
  children: React.ReactNode;
};

/**
 * Apple HIG Bottom Sheet with grabber handle, 44pt header actions,
 * safe-area bottom inset, keyboard avoidance, and dark mode support.
 */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  leadingLabel,
  onLeadingPress,
  doneLabel = 'Xong',
  scrollable = true,
  maxHeightPct = '88%',
  children,
}: SheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.backdrop }]}
          onPress={() => {
            hapticLight();
            onClose();
          }}
          accessibilityLabel="Đóng bảng"
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.groupedBg,
              maxHeight: maxHeightPct,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
              borderColor: colors.separator,
            },
          ]}
        >
          {/* Grabber handle */}
          <View style={styles.grabberRow}>
            <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          </View>

          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <View style={styles.sideSlot}>
              {leadingLabel && onLeadingPress ? (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onLeadingPress();
                  }}
                  style={styles.headerBtn}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.headerBtnText, { color: colors.tint }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {leadingLabel}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.titleSlot}>
              <Text
                style={[styles.title, { color: colors.label }]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  style={[styles.subtitle, { color: colors.secondaryLabel }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <View style={[styles.sideSlot, styles.sideSlotRight]}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  onClose();
                }}
                style={styles.headerBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={doneLabel}
              >
                <Text
                  style={[styles.headerDoneText, { color: colors.tint }]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {doneLabel}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Body */}
          {scrollable ? (
            <ScrollView
              contentContainerStyle={styles.scrollBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.staticBody}>{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  grabberRow: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: radii.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_MIN + 4,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sideSlot: {
    minWidth: 68,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  sideSlotRight: {
    alignItems: 'flex-end',
  },
  titleSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  title: {
    ...typeScale.headline,
  },
  subtitle: {
    ...typeScale.caption1,
    marginTop: 1,
  },
  headerBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  headerBtnText: {
    ...typeScale.body,
  },
  headerDoneText: {
    ...typeScale.headline,
  },
  scrollBody: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  staticBody: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
});
