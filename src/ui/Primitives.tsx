import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useAppTheme } from './ThemeContext';
import { AppIcon, AppIconName } from './Icon';
import { hapticLight, hapticSelect } from './haptics';
import {
  MAX_FONT_SCALE_CHROME,
  radii,
  spacing,
  TOUCH_MIN,
  typeScale,
} from './tokens';

/**
 * iOS Inset Grouped Section (Settings / Lists)
 */
export function GroupedSection({
  title,
  footer,
  children,
  style,
}: {
  title?: string;
  footer?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.sectionWrap, style]}>
      {title ? (
        <Text
          style={[styles.sectionHeader, { color: colors.secondaryLabel }]}
          accessibilityRole="header"
        >
          {title.toUpperCase()}
        </Text>
      ) : null}
      <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
        {children}
      </View>
      {footer ? (
        <Text style={[styles.sectionFooter, { color: colors.secondaryLabel }]}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * iOS Table Row (min 44pt height, hairline separator, leading icon, value/chevron/trailing)
 */
export function ListRow({
  title,
  subtitle,
  value,
  icon,
  iconColor,
  iconBg,
  chevron = false,
  selected = false,
  destructive = false,
  isLast = false,
  onPress,
  onLongPress,
  trailing,
  testID,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  icon?: AppIconName;
  iconColor?: string;
  iconBg?: string;
  chevron?: boolean;
  selected?: boolean;
  destructive?: boolean;
  isLast?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  trailing?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useAppTheme();
  const titleColor = destructive ? colors.danger : colors.label;

  const content = (
    <View style={styles.rowInner}>
      {icon ? (
        <View
          style={[
            styles.rowIconBadge,
            { backgroundColor: iconBg ?? colors.tintSoft },
          ]}
        >
          <AppIcon
            name={icon}
            size={17}
            color={iconColor ?? (destructive ? colors.danger : colors.tint)}
          />
        </View>
      ) : null}
      <View style={styles.rowTextCol}>
        <Text style={[styles.rowTitle, { color: titleColor }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.rowSubtitle, { color: colors.secondaryLabel }]}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.rowValue, { color: colors.secondaryLabel }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {selected ? (
        <AppIcon name="check" size={18} color={colors.tint} weight="semibold" />
      ) : null}
      {chevron ? (
        <AppIcon name="chevronRight" size={15} color={colors.tertiaryLabel} />
      ) : null}
    </View>
  );

  const separatorStyle = !isLast
    ? {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.separator,
      }
    : null;

  if (onPress || onLongPress) {
    return (
      <Pressable
        testID={testID}
        onPress={
          onPress
            ? () => {
                hapticSelect();
                onPress();
              }
            : undefined
        }
        onLongPress={onLongPress}
        style={({ pressed }) => [
          styles.rowContainer,
          separatorStyle,
          pressed && { backgroundColor: colors.fillSecondary },
        ]}
        accessibilityRole="button"
      >
        {content}
      </Pressable>
    );
  }

  return <View style={[styles.rowContainer, separatorStyle]}>{content}</View>;
}

/**
 * iOS Segmented Control
 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  testIDPrefix?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.segmentedTrack, { backgroundColor: colors.fill }]}>
      {options.map(opt => {
        const active = opt.value === value;
        return (
          <Pressable
            key={String(opt.value)}
            testID={testIDPrefix ? `${testIDPrefix}-${String(opt.value)}` : undefined}
            onPress={() => {
              if (!active) {
                hapticSelect();
                onChange(opt.value);
              }
            }}
            style={[
              styles.segmentedItem,
              { flex: Math.max(1, opt.label.length > 4 ? 1.8 : 1) },
              active && [
                styles.segmentedItemActive,
                { backgroundColor: colors.surface },
              ],
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[
                styles.segmentedLabel,
                {
                  color: active ? colors.label : colors.secondaryLabel,
                  fontWeight: active ? '600' : '500',
                },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Native iOS Switch wrapper
 */
export function AppleToggle({
  value,
  onValueChange,
  disabled,
  testID,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <Switch
      testID={testID}
      value={value}
      disabled={disabled}
      onValueChange={next => {
        hapticSelect();
        onValueChange(next);
      }}
      trackColor={{ false: colors.fill, true: colors.tint }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.fill}
    />
  );
}

/**
 * 44pt+ Apple Button
 */
export function AppleButton({
  label,
  icon,
  variant = 'primary',
  disabled = false,
  onPress,
  style,
  testID,
}: {
  label: string;
  icon?: AppIconName;
  variant?: 'primary' | 'tinted' | 'secondary' | 'destructive' | 'plain';
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useAppTheme();

  const bg =
    variant === 'primary'
      ? colors.tint
      : variant === 'tinted'
        ? colors.tintSoft
        : variant === 'secondary'
          ? colors.fill
          : variant === 'destructive'
            ? colors.dangerSoft
            : 'transparent';

  const fg =
    variant === 'primary'
      ? colors.onTint
      : variant === 'tinted'
        ? colors.tint
        : variant === 'destructive'
          ? colors.danger
          : variant === 'plain'
            ? colors.tint
            : colors.label;

  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg },
        pressed && !disabled && styles.buttonPressed,
        disabled && styles.buttonDisabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {icon ? <AppIcon name={icon} size={18} color={fg} weight="medium" /> : null}
      <Text
        style={[styles.buttonText, { color: fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * 44x44pt Apple Stepper Row (replaces tiny 24x24 buttons)
 */
export function StepperRow({
  title,
  subtitle,
  valueLabel,
  onDecrement,
  onIncrement,
  decrementDisabled,
  incrementDisabled,
  isLast = false,
}: {
  title: string;
  subtitle?: string;
  valueLabel: string;
  onDecrement: () => void;
  onIncrement: () => void;
  decrementDisabled?: boolean;
  incrementDisabled?: boolean;
  isLast?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      isLast={isLast}
      trailing={
        <View style={[styles.stepperGroup, { backgroundColor: colors.fill }]}>
          <Pressable
            onPress={() => {
              hapticSelect();
              onDecrement();
            }}
            disabled={decrementDisabled}
            hitSlop={6}
            style={({ pressed }) => [
              styles.stepperBtn,
              pressed && { backgroundColor: colors.fillSecondary },
              decrementDisabled && { opacity: 0.35 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Giảm ${title}`}
          >
            <AppIcon name="minus" size={16} color={colors.label} weight="semibold" />
          </Pressable>
          <Text
            style={[styles.stepperValue, { color: colors.label }]}
            maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
          >
            {valueLabel}
          </Text>
          <Pressable
            onPress={() => {
              hapticSelect();
              onIncrement();
            }}
            disabled={incrementDisabled}
            hitSlop={6}
            style={({ pressed }) => [
              styles.stepperBtn,
              pressed && { backgroundColor: colors.fillSecondary },
              incrementDisabled && { opacity: 0.35 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Tăng ${title}`}
          >
            <AppIcon name="plus" size={16} color={colors.label} weight="semibold" />
          </Pressable>
        </View>
      }
    />
  );
}

/**
 * Floating Undo Toast Banner
 */
export function ToastBanner({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.toast,
        {
          backgroundColor: colors.isDark ? '#2C2C2E' : '#1C1C1E',
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.toastText} numberOfLines={2}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={() => {
            hapticLight();
            onAction();
          }}
          style={styles.toastAction}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={[styles.toastActionText, { color: '#5ED4AA' }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : onDismiss ? (
        <Pressable onPress={onDismiss} style={styles.toastAction} hitSlop={8}>
          <AppIcon name="close" size={16} color="#AEAEB2" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    gap: spacing.xs + 2,
  },
  sectionHeader: {
    ...typeScale.caption1,
    fontWeight: '600',
    letterSpacing: 0.4,
    paddingHorizontal: spacing.lg,
  },
  sectionCard: {
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  sectionFooter: {
    ...typeScale.footnote,
    paddingHorizontal: spacing.lg,
  },
  rowContainer: {
    minHeight: TOUCH_MIN + 4,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    justifyContent: 'center',
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextCol: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...typeScale.body,
  },
  rowSubtitle: {
    ...typeScale.footnote,
  },
  rowValue: {
    ...typeScale.body,
    maxWidth: 140,
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: radii.button,
    padding: 3,
    minHeight: 38,
  },
  segmentedItem: {
    flex: 1,
    minHeight: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentedItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 1,
  },
  segmentedLabel: {
    ...typeScale.footnote,
  },
  button: {
    minHeight: TOUCH_MIN,
    borderRadius: radii.button,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonPressed: {
    opacity: 0.78,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    ...typeScale.headline,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.button,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    ...typeScale.subheadline,
    fontWeight: '600',
    minWidth: 52,
    textAlign: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 6,
  },
  toastText: {
    ...typeScale.subheadline,
    color: '#FFFFFF',
    flex: 1,
  },
  toastAction: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  toastActionText: {
    ...typeScale.headline,
    fontSize: 15,
  },
});
