import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppIcon,
  AppIconName,
  AppleButton,
  hapticLight,
  hapticSelect,
  radii,
  spacing,
  TOUCH_MIN,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

const PAGES: readonly {
  icon: AppIconName;
  title: string;
  body: string;
  accentBg: string;
}[] = [
  {
    icon: 'musicNotes',
    title: 'Chép & đọc nhạc gọn gàng',
    body: 'Chạm trực tiếp lên khuông để ghi nốt, dán cả đoạn lời tiếng Việt để tự rải chữ, và tự tạo hợp âm đệm chỉ với một chạm.',
    accentBg: 'rgba(20, 103, 83, 0.14)',
  },
  {
    icon: 'camera',
    title: 'Quét từ ảnh & tệp .pdf',
    body: 'Chụp ảnh bản nhạc giấy hoặc chọn tệp .pdf, .xml để chuyển ngay thành bản nhạc có thể đổi giọng và nghe thử.',
    accentBg: 'rgba(184, 110, 0, 0.14)',
  },
  {
    icon: 'ear',
    title: 'Nghe thử đệm đàn & Luyện tai nghe',
    body: 'Nghe thử với tiếng Piano, Organ, Guitar, bật Rải âm nhiều kiểu, trình diễn toàn màn hình và luyện tai nghe nhạc mỗi ngày.',
    accentBg: 'rgba(20, 103, 83, 0.14)',
  },
];

export function OnboardingModal({
  visible,
  onDone,
}: {
  visible: boolean;
  onDone: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);

  if (!visible) return null;

  const current = PAGES[page];
  const isLast = page === PAGES.length - 1;

  function handleNext() {
    if (isLast) {
      setPage(0);
      onDone();
    } else {
      hapticSelect();
      setPage(p => p + 1);
    }
  }

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onDone}>
      <View style={[styles.backdrop, { backgroundColor: colors.bg }]}>
        <View
          style={[
            styles.root,
            {
              paddingTop: Math.max(insets.top, spacing.lg),
              paddingBottom: Math.max(insets.bottom, spacing.xl),
            },
          ]}
        >
        {/* Top Skip button */}
        <View style={styles.topRow}>
          <Text style={[styles.brand, { color: colors.tint }]}>HymnSheet</Text>
          <Pressable
            testID="onboarding-skip"
            onPress={() => {
              hapticLight();
              setPage(0);
              onDone();
            }}
            hitSlop={8}
            style={styles.skipBtn}
            accessibilityRole="button"
          >
            <Text style={[styles.skipText, { color: colors.secondaryLabel }]}>Bỏ qua</Text>
          </Pressable>
        </View>

        {/* Center Hero */}
        <View style={styles.center}>
          <View style={[styles.iconCircle, { backgroundColor: current.accentBg }]}>
            <AppIcon name={current.icon} size={46} color={colors.tint} />
          </View>
          <Text style={[styles.title, { color: colors.label }]}>{current.title}</Text>
          <Text style={[styles.body, { color: colors.secondaryLabel }]}>{current.body}</Text>
        </View>

        {/* Footer dots + CTA */}
        <View style={styles.footer}>
          <View style={styles.dots}>
            {PAGES.map((_, idx) => (
              <Pressable
                key={idx}
                onPress={() => {
                  hapticSelect();
                  setPage(idx);
                }}
                hitSlop={8}
                style={[
                  styles.dot,
                  {
                    backgroundColor: idx === page ? colors.tint : colors.border,
                    width: idx === page ? 22 : 8,
                  },
                ]}
              />
            ))}
          </View>

          <AppleButton
            testID="onboarding-next"
            label={isLast ? 'Bắt đầu ngay' : 'Tiếp tục'}
            onPress={handleNext}
          />
        </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  root: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'space-between',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_MIN,
  },
  brand: {
    fontFamily: uiFonts.songTitle,
    fontSize: 20,
  },
  skipBtn: {
    minHeight: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  skipText: {
    ...typeScale.body,
  },
  center: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  iconCircle: {
    width: 104,
    height: 104,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontFamily: uiFonts.songTitle,
    fontSize: 28,
    lineHeight: 35,
    textAlign: 'center',
  },
  body: {
    ...typeScale.body,
    textAlign: 'center',
    lineHeight: 25,
  },
  footer: {
    gap: spacing.xl,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    height: 8,
    borderRadius: radii.pill,
  },
});
