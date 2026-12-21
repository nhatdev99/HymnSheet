import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GroupedSection, ListRow, spacing, typeScale, useAppTheme } from '../ui';

export type ToolRouteName =
  | 'EarTraining'
  | 'SightReading'
  | 'Metronome'
  | 'Tuner'
  | 'CircleOfFifths';

export function ToolsHubScreen({
  onOpenTool,
}: {
  onOpenTool: (route: ToolRouteName) => void;
}) {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();

  const amberBg = isDark ? 'rgba(255, 180, 67, 0.18)' : 'rgba(184, 110, 0, 0.12)';
  const amberFg = isDark ? '#FFC86B' : '#9A5B00';
  const blueBg = isDark ? 'rgba(10, 132, 255, 0.20)' : 'rgba(0, 122, 255, 0.12)';
  const blueFg = isDark ? '#64D2FF' : '#0066CC';

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'ios' ? insets.top + spacing.sm : spacing.lg,
            paddingBottom: spacing.xxxl + 56,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerBlock}>
          <Text style={[styles.largeTitle, { color: colors.label }]} accessibilityRole="header">
            Công cụ
          </Text>
          <Text style={[styles.headerSub, { color: colors.secondaryLabel }]}>
            Luyện tập & tiện ích bỏ túi cho người chơi đàn
          </Text>
        </View>

        <GroupedSection title="Luyện tập mỗi ngày">
          <ListRow
            testID="tool-ear-training"
            title="Luyện tai nghe nhạc"
            subtitle="Đoán nốt, hợp âm Trưởng/Thứ/7 và quãng bằng tiếng đàn thật"
            icon="ear"
            chevron
            onPress={() => onOpenTool('EarTraining')}
          />
          <ListRow
            testID="tool-sight-reading"
            title="Đọc nốt nhanh trên khuông"
            subtitle="Nhìn nốt khóa Sol, bấm đúng Đô Rê Mi và giữ chuỗi kỷ lục"
            icon="musicNote"
            iconBg={blueBg}
            iconColor={blueFg}
            chevron
            isLast
            onPress={() => onOpenTool('SightReading')}
          />
        </GroupedSection>

        <GroupedSection title="Nhạc cụ bỏ túi">
          <ListRow
            testID="tool-metronome"
            title="Máy gõ nhịp độc lập"
            subtitle="Nhịp 2/4 · 3/4 · 4/4 · 6/8, đèn phách nháy và Chạm bắt nhịp"
            icon="metronome"
            iconBg={amberBg}
            iconColor={amberFg}
            chevron
            onPress={() => onOpenTool('Metronome')}
          />
          <ListRow
            testID="tool-tuner"
            title="Máy lên dây đàn Guitar"
            subtitle="Đo cao độ tự động qua micro kèm 6 dây mẫu E-A-D-G-B-e"
            icon="tune"
            chevron
            onPress={() => onOpenTool('Tuner')}
          />
          <ListRow
            testID="tool-circle-of-fifths"
            title="Vòng quãng 5 & Tra cứu hợp âm"
            subtitle="Xem họ 7 hợp âm của 24 giọng kèm thế bấm Guitar & phím Piano"
            icon="chords"
            iconBg={blueBg}
            iconColor={blueFg}
            chevron
            isLast
            onPress={() => onOpenTool('CircleOfFifths')}
          />
        </GroupedSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xl,
    maxWidth: 820,
    width: '100%',
    alignSelf: 'center',
  },
  headerBlock: {
    paddingTop: spacing.xs,
    gap: 2,
  },
  largeTitle: {
    ...typeScale.largeTitle,
  },
  headerSub: {
    ...typeScale.footnote,
  },
});
