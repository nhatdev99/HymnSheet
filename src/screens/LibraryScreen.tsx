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
import { extractOpeningLyrics } from '../music/sampleScore';
import { keyLabel, Score, shortKeyLabel } from '../score';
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
  SegmentedControl,
  showNativeActionSheet,
  spacing,
  TOUCH_MIN,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

type FilterMode = 'all' | 'pinned';
type SortMode = 'recent' | 'title' | 'key';

const FILTER_OPTIONS: readonly { value: FilterMode; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pinned', label: 'Đã ghim' },
];

const SORT_LABELS: Record<SortMode, string> = {
  recent: 'Mới sửa',
  title: 'Tên A–Z',
  key: 'Theo giọng',
};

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

function keyBadgeColors(mode: 'major' | 'minor', isDark: boolean) {
  if (mode === 'minor') {
    return isDark
      ? { bg: 'rgba(255, 180, 67, 0.18)', text: '#FFC86B' }
      : { bg: 'rgba(184, 110, 0, 0.12)', text: '#9A5B00' };
  }
  return isDark
    ? { bg: 'rgba(63, 181, 143, 0.20)', text: '#5ED4AA' }
    : { bg: 'rgba(20, 103, 83, 0.12)', text: '#146753' };
}

export function LibraryScreen({
  onOpenEditor,
}: {
  onOpenEditor: (scoreId: string) => void;
}) {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const {
    scores,
    setlists,
    loadError,
    retryLoad,
    addScore,
    cloneScore,
    deleteScore,
    togglePinScore,
    openExport,
    openPerformanceForScore,
    openScan,
  } = useAppState();

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [scoreMenuTarget, setScoreMenuTarget] = useState<Score | null>(null);

  // Most recently updated score for the featured "Continue" Apple Books-style card
  const latestScore = useMemo(() => {
    if (!scores || scores.length === 0) return null;
    return [...scores].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  }, [scores]);

  const filteredScores = useMemo(() => {
    if (!scores) return [];
    const q = query.trim().toLowerCase();
    let list = scores.filter(s => {
      if (filterMode === 'pinned' && !s.pinned) return false;
      if (!q) return true;
      const title = (s.title || '').toLowerCase();
      const composer = (s.composer || '').toLowerCase();
      const key = keyLabel(s.key).toLowerCase();
      const opening = extractOpeningLyrics(s, 10).toLowerCase();
      return title.includes(q) || composer.includes(q) || key.includes(q) || opening.includes(q);
    });

    list = [...list].sort((a, b) => {
      // Pinned songs always float to top
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      if (sortMode === 'title') {
        return (a.title || '').localeCompare(b.title || '', 'vi');
      }
      if (sortMode === 'key') {
        return keyLabel(a.key).localeCompare(keyLabel(b.key), 'vi');
      }
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    });

    return list;
  }, [scores, query, filterMode, sortMode]);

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

  function cycleSortMode() {
    hapticSelect();
    setSortMode(prev => (prev === 'recent' ? 'title' : prev === 'title' ? 'key' : 'recent'));
  }

  function buildScoreMenuItems(item: Score): ActionMenuItem[] {
    return [
      {
        id: 'pin',
        label: item.pinned ? 'Bỏ ghim khỏi đầu trang' : 'Ghim lên đầu thư viện',
        icon: item.pinned ? 'star' : 'starFilled',
        onPress: () => togglePinScore(item.id),
      },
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
        subtitle: 'PDF, văn bản Zalo, .xml, .json',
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

  const latestOpening = latestScore ? extractOpeningLyrics(latestScore, 10) : '';
  const showHero = Boolean(latestScore) && query.trim().length === 0 && filterMode === 'all';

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
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Apple Large Title Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.largeTitle, { color: colors.label }]}
              accessibilityRole="header"
            >
              Thư viện
            </Text>
            {scores && scores.length > 0 ? (
              <Text style={[styles.headerSub, { color: colors.secondaryLabel }]}>
                {scores.length} bản nhạc
                {setlists.length > 0 ? ` · ${setlists.length} danh sách hát` : ''}
              </Text>
            ) : null}
          </View>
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

        {/* Featured "Continue Recent" Card (Apple Books / Apple Music style) */}
        {showHero && latestScore ? (
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.separator,
              },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View style={[styles.heroEyebrowPill, { backgroundColor: colors.tintSoft }]}>
                <AppIcon name="musicNotes" size={12} color={colors.tint} />
                <Text style={[styles.heroEyebrowText, { color: colors.tint }]}>
                  TIẾP TỤC BÀI GẦN NHẤT
                </Text>
              </View>
              <Text style={[styles.heroMetaChip, { color: colors.secondaryLabel }]}>
                {shortKeyLabel(latestScore.key)} · {latestScore.meter}
              </Text>
            </View>

            <Text style={[styles.heroTitle, { color: colors.label }]} numberOfLines={2}>
              {latestScore.title.trim() || 'Bản nhạc chưa đặt tên'}
            </Text>
            {latestOpening ? (
              <Text style={[styles.heroLyrics, { color: colors.secondaryLabel }]} numberOfLines={1}>
                “{latestOpening}”
              </Text>
            ) : null}

            <View style={styles.heroActions}>
              <View style={{ flex: 1 }}>
                <AppleButton
                  testID="hero-continue-edit"
                  label="Soạn tiếp"
                  icon="edit"
                  onPress={() => onOpenEditor(latestScore.id)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <AppleButton
                  testID="hero-continue-perform"
                  label="Trình diễn"
                  icon="stage"
                  variant="tinted"
                  onPress={() => openPerformanceForScore(latestScore.id)}
                />
              </View>
            </View>
          </View>
        ) : null}

        {/* 2 Quick-Action Cards */}
        {scores && scores.length > 0 && query.trim().length === 0 ? (
          <View style={styles.quickRow}>
            <Pressable
              testID="quick-create-score"
              onPress={() => {
                hapticLight();
                const created = addScore();
                onOpenEditor(created.id);
              }}
              style={({ pressed }) => [
                styles.quickCard,
                { backgroundColor: colors.surface, borderColor: colors.separator },
                pressed && { opacity: 0.78 },
              ]}
              accessibilityRole="button"
            >
              <View style={[styles.quickIconWrap, { backgroundColor: colors.tintSoft }]}>
                <AppIcon name="plus" size={18} color={colors.tint} weight="semibold" />
              </View>
              <Text style={[styles.quickTitle, { color: colors.label }]}>Tạo bản nhạc</Text>
              <Text style={[styles.quickSub, { color: colors.secondaryLabel }]} numberOfLines={1}>
                Chép nốt & hợp âm
              </Text>
            </Pressable>

            <Pressable
              testID="quick-scan-score"
              onPress={() => {
                hapticLight();
                openScan(null);
              }}
              style={({ pressed }) => [
                styles.quickCard,
                { backgroundColor: colors.surface, borderColor: colors.separator },
                pressed && { opacity: 0.78 },
              ]}
              accessibilityRole="button"
            >
              <View
                style={[
                  styles.quickIconWrap,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 180, 67, 0.18)'
                      : 'rgba(184, 110, 0, 0.12)',
                  },
                ]}
              >
                <AppIcon
                  name="camera"
                  size={18}
                  color={isDark ? '#FFC86B' : '#9A5B00'}
                  weight="semibold"
                />
              </View>
              <Text style={[styles.quickTitle, { color: colors.label }]}>Quét ảnh / PDF</Text>
              <Text style={[styles.quickSub, { color: colors.secondaryLabel }]} numberOfLines={1}>
                Hoặc mở .xml, .json
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Search + Filter & Sort Bar */}
        {scores && scores.length > 0 ? (
          <View style={styles.controlsCol}>
            <View style={[styles.searchBox, { backgroundColor: colors.fill }]}>
              <AppIcon name="search" size={17} color={colors.secondaryLabel} />
              <TextInput
                testID="library-search-input"
                value={query}
                onChangeText={setQuery}
                placeholder="Tìm tên bài, lời mở đầu, giọng…"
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

            <View style={styles.filterRow}>
              <View style={{ flex: 1 }}>
                <SegmentedControl
                  options={FILTER_OPTIONS}
                  value={filterMode}
                  onChange={setFilterMode}
                  testIDPrefix="library-filter"
                />
              </View>
              <Pressable
                testID="library-sort-button"
                onPress={cycleSortMode}
                style={({ pressed }) => [
                  styles.sortBtn,
                  { backgroundColor: colors.surface, borderColor: colors.separator },
                  pressed && { opacity: 0.75 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Sắp xếp: ${SORT_LABELS[sortMode]}`}
              >
                <AppIcon name="sort" size={15} color={colors.tint} />
                <Text
                  style={[styles.sortText, { color: colors.label }]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {SORT_LABELS[sortMode]}
                </Text>
              </Pressable>
            </View>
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
              {filterMode === 'pinned'
                ? 'Chưa có bản nhạc nào được ghim. Chạm biểu tượng ngôi sao để ghim bài hay dùng.'
                : `Không tìm thấy bài hát phù hợp với "${query.trim()}".`}
            </Text>
          </View>
        ) : (
          <GroupedSection title={`${filteredScores.length} bản nhạc`}>
            {filteredScores.map((item, idx) => {
              const isLast = idx === filteredScores.length - 1;
              const dateStr = item.updatedAt ? formatDate(item.updatedAt) : '';
              const opening = extractOpeningLyrics(item, 7);
              const badge = keyBadgeColors(item.key.mode, isDark);
              const meta = [`Nhịp ${item.meter}`, `${item.measures.length} ô`, dateStr]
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
                  {/* Harmonious Key Badge */}
                  <View style={[styles.keyBadge, { backgroundColor: badge.bg }]}>
                    <Text
                      style={[styles.keyBadgeText, { color: badge.text }]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                    >
                      {shortKeyLabel(item.key)}
                    </Text>
                  </View>

                  <View style={styles.scoreTextCol}>
                    <Text
                      style={[styles.scoreTitle, { color: colors.label }]}
                      numberOfLines={1}
                    >
                      {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                    </Text>
                    {opening ? (
                      <Text
                        style={[styles.scoreOpening, { color: colors.secondaryLabel }]}
                        numberOfLines={1}
                      >
                        {opening}
                      </Text>
                    ) : null}
                    <Text
                      style={[styles.scoreMeta, { color: colors.tertiaryLabel }]}
                      numberOfLines={1}
                    >
                      {meta}
                    </Text>
                  </View>

                  {/* 1-tap Star Pin button */}
                  <Pressable
                    testID={`library-score-pin-${idx}`}
                    onPress={e => {
                      e.stopPropagation();
                      hapticSelect();
                      togglePinScore(item.id);
                    }}
                    hitSlop={4}
                    style={({ pressed }) => [
                      styles.rowPinBtn,
                      pressed && { opacity: 0.65 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={item.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                  >
                    <AppIcon
                      name={item.pinned ? 'starFilled' : 'star'}
                      size={18}
                      color={item.pinned ? '#E5A00D' : colors.tertiaryLabel}
                    />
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
  root: { flex: 1 },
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
    gap: spacing.md,
  },
  largeTitle: {
    ...typeScale.largeTitle,
  },
  headerSub: {
    ...typeScale.footnote,
    marginTop: 2,
  },
  addIconBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: radii.sheet,
    padding: spacing.lg,
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  heroEyebrowText: {
    ...typeScale.caption2,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  heroMetaChip: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
  heroTitle: {
    fontFamily: uiFonts.songTitle,
    fontSize: 22,
    lineHeight: 28,
    marginTop: 2,
  },
  heroLyrics: {
    ...typeScale.subheadline,
    fontStyle: 'italic',
  },
  heroActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickCard: {
    flex: 1,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  quickTitle: {
    ...typeScale.headline,
    fontSize: 15,
  },
  quickSub: {
    ...typeScale.caption1,
  },
  controlsCol: {
    gap: spacing.sm,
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
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.button,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sortText: {
    ...typeScale.footnote,
    fontWeight: '600',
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
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  noMatchText: {
    ...typeScale.subheadline,
    textAlign: 'center',
  },
  scoreRow: {
    minHeight: 72,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  keyBadge: {
    width: 44,
    height: 44,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  keyBadgeText: {
    ...typeScale.footnote,
    fontWeight: '700',
  },
  scoreTextCol: {
    flex: 1,
    gap: 2,
  },
  scoreTitle: {
    fontFamily: uiFonts.songTitle,
    fontSize: 17,
    lineHeight: 22,
  },
  scoreOpening: {
    ...typeScale.footnote,
  },
  scoreMeta: {
    ...typeScale.caption1,
  },
  rowPinBtn: {
    width: 38,
    height: TOUCH_MIN,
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
