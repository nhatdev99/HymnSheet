import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyLabel, Score } from '../score';
import { useAppState } from '../state/AppStateContext';
import {
  ActionMenuItem,
  ActionMenuSheet,
  AppIcon,
  AppleButton,
  GroupedSection,
  hapticLight,
  hapticSelect,
  MAX_FONT_SCALE_CHROME,
  radii,
  showNativeActionSheet,
  spacing,
  TOUCH_MIN,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

function formatDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function LibraryScreen({
  onOpenEditor,
}: {
  onOpenEditor: (scoreId: string) => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const {
    scores,
    loadError,
    retryLoad,
    addScore,
    cloneScore,
    deleteScore,
    openExport,
    openPerformanceForScore,
    openScan,
  } = useAppState();

  const [query, setQuery] = useState('');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [scoreMenuTarget, setScoreMenuTarget] = useState<Score | null>(null);

  const filteredScores = useMemo(() => {
    if (!scores) return [];
    const q = query.trim().toLowerCase();
    if (!q) return scores;
    return scores.filter(s => {
      const title = (s.title || '').toLowerCase();
      const composer = (s.composer || '').toLowerCase();
      const key = keyLabel(s.key).toLowerCase();
      return title.includes(q) || composer.includes(q) || key.includes(q);
    });
  }, [scores, query]);

  const addMenuItems: ActionMenuItem[] = [
    {
      id: 'new',
      label: 'Tạo bản nhạc mới',
      subtitle: 'Bắt đầu với khuông nhạc trống',
      icon: 'musicNote',
      onPress: () => {
        const created = addScore();
        onOpenEditor(created.id);
      },
    },
    {
      id: 'scan',
      label: 'Quét từ ảnh hoặc PDF',
      subtitle: 'Chụp ảnh bản nhạc hoặc mở tệp .pdf, .xml, .json',
      icon: 'camera',
      onPress: () => openScan(null),
    },
  ];

  function handlePressAdd() {
    hapticLight();
    if (!showNativeActionSheet('Thêm bản nhạc', addMenuItems)) {
      setAddMenuOpen(true);
    }
  }

  function buildScoreMenuItems(item: Score): ActionMenuItem[] {
    return [
      {
        id: 'perform',
        label: 'Trình diễn',
        subtitle: 'Mở chế độ đọc nhạc toàn màn hình',
        icon: 'stage',
        onPress: () => openPerformanceForScore(item.id),
      },
      {
        id: 'edit',
        label: 'Soạn nhạc',
        icon: 'edit',
        onPress: () => onOpenEditor(item.id),
      },
      {
        id: 'duplicate',
        label: 'Nhân bản',
        icon: 'duplicate',
        onPress: () => cloneScore(item),
      },
      {
        id: 'export',
        label: 'Xuất & In',
        subtitle: 'PDF, tệp nhạc (.xml), sao lưu (.json)',
        icon: 'share',
        onPress: () => openExport(item),
      },
      {
        id: 'delete',
        label: 'Xóa bản nhạc',
        icon: 'trash',
        destructive: true,
        onPress: () => deleteScore(item.id),
      },
    ];
  }

  function handleOpenScoreMenu(item: Score) {
    hapticSelect();
    const items = buildScoreMenuItems(item);
    if (!showNativeActionSheet(item.title.trim() || 'Bản nhạc chưa đặt tên', items)) {
      setScoreMenuTarget(item);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'ios' ? insets.top + spacing.sm : spacing.lg,
            paddingBottom: spacing.xxxl + 40,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Apple Large Title Header */}
        <View style={styles.headerRow}>
          <Text
            style={[styles.largeTitle, { color: colors.label }]}
            accessibilityRole="header"
          >
            Thư viện
          </Text>
          <Pressable
            testID="library-add-button"
            onPress={handlePressAdd}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addIconBtn,
              { backgroundColor: colors.tint },
              pressed && { opacity: 0.78 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Thêm bản nhạc"
          >
            <AppIcon name="plus" size={20} color={colors.onTint} weight="semibold" />
          </Pressable>
        </View>

        {/* iOS Search Field */}
        {scores && scores.length > 0 ? (
          <View style={[styles.searchBox, { backgroundColor: colors.fill }]}>
            <AppIcon name="search" size={17} color={colors.secondaryLabel} />
            <TextInput
              testID="library-search-input"
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm bài hát, tác giả, giọng…"
              placeholderTextColor={colors.tertiaryLabel}
              style={[styles.searchInput, { color: colors.label }]}
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
            {query.length > 0 && Platform.OS !== 'ios' ? (
              <Pressable
                onPress={() => setQuery('')}
                hitSlop={8}
                accessibilityLabel="Xóa từ khóa"
              >
                <AppIcon name="close" size={16} color={colors.secondaryLabel} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Loading / Error / Empty / List */}
        {loadError ? (
          <GroupedSection>
            <View style={styles.stateBox}>
              <Text style={[styles.stateTitle, { color: colors.label }]}>
                Không đọc được thư viện
              </Text>
              <Text style={[styles.stateBody, { color: colors.secondaryLabel }]}>
                Ứng dụng tạm thời chưa truy cập được bộ nhớ lưu trữ trên máy.
              </Text>
              <AppleButton label="Thử lại" onPress={retryLoad} />
            </View>
          </GroupedSection>
        ) : scores === null ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.tint} />
          </View>
        ) : scores.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.tintSoft }]}>
              <AppIcon name="musicNotes" size={32} color={colors.tint} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.label }]}>
              Chưa có bản nhạc nào
            </Text>
            <Text style={[styles.emptySub, { color: colors.secondaryLabel }]}>
              Tạo bản nhạc mới để chép nốt và hợp âm, hoặc quét trực tiếp từ ảnh chụp và tệp PDF.
            </Text>
            <View style={styles.emptyActions}>
              <AppleButton
                label="Tạo bản nhạc"
                icon="plus"
                onPress={() => {
                  const created = addScore();
                  onOpenEditor(created.id);
                }}
              />
              <AppleButton
                label="Quét / Nhập bản nhạc"
                icon="camera"
                variant="tinted"
                onPress={() => openScan(null)}
              />
            </View>
          </View>
        ) : filteredScores.length === 0 ? (
          <View style={styles.noMatchWrap}>
            <Text style={[styles.noMatchText, { color: colors.secondaryLabel }]}>
              Không tìm thấy bài hát phù hợp với "{query.trim()}".
            </Text>
          </View>
        ) : (
          <GroupedSection title={`${filteredScores.length} bản nhạc`}>
            {filteredScores.map((item, idx) => {
              const isLast = idx === filteredScores.length - 1;
              const dateStr = item.updatedAt ? formatDate(item.updatedAt) : '';
              const meta = [
                keyLabel(item.key),
                `Nhịp ${item.meter}`,
                `${item.measures.length} ô`,
                dateStr,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <Pressable
                  key={item.id}
                  testID={`library-score-${idx}`}
                  onPress={() => {
                    hapticSelect();
                    onOpenEditor(item.id);
                  }}
                  onLongPress={() => handleOpenScoreMenu(item)}
                  style={({ pressed }) => [
                    styles.scoreRow,
                    !isLast && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.separator,
                    },
                    pressed && { backgroundColor: colors.fillSecondary },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={item.title.trim() || 'Bản nhạc chưa đặt tên'}
                >
                  <View style={styles.scoreTextCol}>
                    <Text
                      style={[styles.scoreTitle, { color: colors.label }]}
                      numberOfLines={1}
                    >
                      {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                    </Text>
                    <Text
                      style={[styles.scoreMeta, { color: colors.secondaryLabel }]}
                      numberOfLines={1}
                    >
                      {meta}
                    </Text>
                  </View>

                  <Pressable
                    testID={`library-score-play-${idx}`}
                    onPress={e => {
                      e.stopPropagation();
                      hapticLight();
                      openPerformanceForScore(item.id);
                    }}
                    hitSlop={4}
                    style={({ pressed }) => [
                      styles.rowActionBtn,
                      { backgroundColor: colors.tintSoft },
                      pressed && { opacity: 0.7 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Trình diễn ${item.title.trim() || 'bản nhạc'}`}
                  >
                    <AppIcon name="stage" size={17} color={colors.tint} />
                  </Pressable>

                  <Pressable
                    testID={`library-score-more-${idx}`}
                    onPress={e => {
                      e.stopPropagation();
                      handleOpenScoreMenu(item);
                    }}
                    hitSlop={4}
                    style={({ pressed }) => [
                      styles.rowMoreBtn,
                      pressed && { opacity: 0.6 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Tùy chọn bản nhạc"
                  >
                    <AppIcon name="more" size={22} color={colors.secondaryLabel} />
                  </Pressable>
                </Pressable>
              );
            })}
          </GroupedSection>
        )}
      </ScrollView>

      {/* Fallback sheets for Web / Android */}
      <ActionMenuSheet
        visible={addMenuOpen}
        onClose={() => setAddMenuOpen(false)}
        title="Thêm bản nhạc"
        items={addMenuItems}
      />

      <ActionMenuSheet
        visible={scoreMenuTarget !== null}
        onClose={() => setScoreMenuTarget(null)}
        title={scoreMenuTarget?.title.trim() || 'Bản nhạc chưa đặt tên'}
        subtitle={
          scoreMenuTarget
            ? `${keyLabel(scoreMenuTarget.key)} · Nhịp ${scoreMenuTarget.meter}`
            : undefined
        }
        items={scoreMenuTarget ? buildScoreMenuItems(scoreMenuTarget) : []}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    maxWidth: 820,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  largeTitle: {
    ...typeScale.largeTitle,
  },
  addIconBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: radii.button,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  searchInput: {
    ...typeScale.body,
    flex: 1,
    paddingVertical: spacing.sm,
  },
  loadingWrap: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center',
  },
  stateBox: {
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
  },
  stateTitle: {
    ...typeScale.headline,
  },
  stateBody: {
    ...typeScale.subheadline,
    textAlign: 'center',
  },
  emptyCard: {
    borderRadius: radii.sheet,
    padding: spacing.xxl,
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.sheet,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    ...typeScale.title3,
    textAlign: 'center',
  },
  emptySub: {
    ...typeScale.subheadline,
    textAlign: 'center',
    maxWidth: 320,
  },
  emptyActions: {
    width: '100%',
    maxWidth: 300,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  noMatchWrap: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  noMatchText: {
    ...typeScale.subheadline,
  },
  scoreRow: {
    minHeight: 64,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  scoreTextCol: {
    flex: 1,
    gap: 3,
  },
  scoreTitle: {
    fontFamily: uiFonts.songTitle,
    fontSize: 18,
    lineHeight: 23,
  },
  scoreMeta: {
    ...typeScale.footnote,
  },
  rowActionBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMoreBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
