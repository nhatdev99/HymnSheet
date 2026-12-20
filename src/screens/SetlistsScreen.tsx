import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyLabel } from '../score';
import {
  createSetlist,
  resolveSetlistScores,
  Setlist,
} from '../services/performanceStorage';
import { useAppState } from '../state/AppStateContext';
import {
  AppIcon,
  AppleButton,
  GroupedSection,
  hapticLight,
  hapticSelect,
  ListRow,
  radii,
  Sheet,
  spacing,
  TOUCH_MIN,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

export function SetlistsScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const {
    scores,
    setlists,
    setSetlists,
    openPerformanceForSetlist,
    showToast,
    dismissToast,
  } = useAppState();

  const allScores = scores ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');

  const editingSetlist = useMemo(
    () => setlists.find(s => s.id === editingId) ?? null,
    [setlists, editingId],
  );

  function handleCreateSetlist() {
    const trimmed = newName.trim() || `Danh sách ${setlists.length + 1}`;
    const created = createSetlist(trimmed, []);
    setSetlists([created, ...setlists]);
    setNewName('');
    setCreateOpen(false);
    setEditingId(created.id);
  }

  function updateSetlist(next: Setlist) {
    setSetlists(
      setlists.map(item =>
        item.id === next.id ? { ...next, updatedAt: Date.now() } : item,
      ),
    );
  }

  function deleteSetlistWithUndo(target: Setlist) {
    const idx = setlists.findIndex(s => s.id === target.id);
    setSetlists(setlists.filter(s => s.id !== target.id));
    if (editingId === target.id) setEditingId(null);
    showToast(`Đã xóa "${target.name}".`, 'Hoàn tác', () => {
      const copy = [...setlists];
      if (!copy.some(s => s.id === target.id)) {
        copy.splice(Math.max(0, Math.min(idx, copy.length)), 0, target);
      }
      setSetlists(copy);
      dismissToast();
    });
  }

  function toggleSongInSetlist(sl: Setlist, scoreId: string) {
    const exists = sl.scoreIds.includes(scoreId);
    const nextIds = exists
      ? sl.scoreIds.filter(id => id !== scoreId)
      : [...sl.scoreIds, scoreId];
    updateSetlist({ ...sl, scoreIds: nextIds });
  }

  function moveSong(sl: Setlist, index: number, delta: -1 | 1) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sl.scoreIds.length) return;
    const nextIds = [...sl.scoreIds];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIdx, 0, moved);
    updateSetlist({ ...sl, scoreIds: nextIds });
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
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.largeTitle, { color: colors.label }]} accessibilityRole="header">
            Danh sách hát
          </Text>
          <Pressable
            testID="setlist-add-button"
            onPress={() => {
              hapticLight();
              setNewName('');
              setCreateOpen(true);
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addIconBtn,
              { backgroundColor: colors.tint },
              pressed && { opacity: 0.78 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Tạo danh sách hát mới"
          >
            <AppIcon name="plus" size={20} color={colors.onTint} weight="semibold" />
          </Pressable>
        </View>

        {setlists.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.tintSoft }]}>
              <AppIcon name="setlist" size={30} color={colors.tint} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.label }]}>
              Chưa có danh sách hát
            </Text>
            <Text style={[styles.emptySub, { color: colors.secondaryLabel }]}>
              Gom nhiều bài hát theo buổi lễ hay chương trình để chuyển bài nhanh khi trình diễn.
            </Text>
            <View style={styles.emptyActions}>
              <AppleButton
                label="Tạo danh sách hát"
                icon="plus"
                onPress={() => {
                  setNewName('');
                  setCreateOpen(true);
                }}
              />
            </View>
          </View>
        ) : (
          <GroupedSection title={`${setlists.length} danh sách`}>
            {setlists.map((sl, idx) => {
              const resolved = resolveSetlistScores(allScores, sl.scoreIds);
              const isLast = idx === setlists.length - 1;
              return (
                <ListRow
                  key={sl.id}
                  testID={`setlist-row-${idx}`}
                  title={sl.name}
                  subtitle={
                    resolved.length > 0
                      ? `${resolved.length} bài hát`
                      : 'Chưa có bài hát nào'
                  }
                  icon="setlist"
                  isLast={isLast}
                  chevron
                  onPress={() => setEditingId(sl.id)}
                  trailing={
                    resolved.length > 0 ? (
                      <Pressable
                        onPress={e => {
                          e.stopPropagation();
                          hapticLight();
                          openPerformanceForSetlist(sl);
                        }}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.playPill,
                          { backgroundColor: colors.tintSoft },
                          pressed && { opacity: 0.75 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Trình diễn ${sl.name}`}
                      >
                        <AppIcon name="play" size={14} color={colors.tint} />
                      </Pressable>
                    ) : null
                  }
                />
              );
            })}
          </GroupedSection>
        )}
      </ScrollView>

      {/* Create Setlist Sheet */}
      <Sheet
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Danh sách hát mới"
        doneLabel="Hủy"
      >
        <GroupedSection title="Tên danh sách">
          <View style={styles.inputRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Ví dụ: Lễ Chúa Nhật, Tập ca đoàn…"
              placeholderTextColor={colors.tertiaryLabel}
              style={[styles.textInput, { color: colors.label }]}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleCreateSetlist}
            />
          </View>
        </GroupedSection>
        <AppleButton label="Tạo danh sách" icon="plus" onPress={handleCreateSetlist} />
      </Sheet>

      {/* Edit / Run Setlist Sheet */}
      <Sheet
        visible={editingSetlist !== null}
        onClose={() => setEditingId(null)}
        title={editingSetlist?.name || 'Danh sách hát'}
        doneLabel="Xong"
      >
        {editingSetlist ? (
          <>
            {resolveSetlistScores(allScores, editingSetlist.scoreIds).length > 0 ? (
              <AppleButton
                label="Bắt đầu trình diễn"
                icon="stage"
                onPress={() => {
                  const target = editingSetlist;
                  setEditingId(null);
                  openPerformanceForSetlist(target);
                }}
              />
            ) : null}

            <GroupedSection title="Tên danh sách">
              <View style={styles.inputRow}>
                <TextInput
                  value={editingSetlist.name}
                  onChangeText={text => updateSetlist({ ...editingSetlist, name: text })}
                  placeholder="Tên danh sách hát"
                  placeholderTextColor={colors.tertiaryLabel}
                  style={[styles.textInput, { color: colors.label }]}
                />
              </View>
            </GroupedSection>

            {/* Ordered songs in setlist */}
            {(() => {
              const resolved = resolveSetlistScores(allScores, editingSetlist.scoreIds);
              return (
                <GroupedSection
                  title={`Thứ tự trình diễn (${resolved.length})`}
                  footer={
                    resolved.length > 1
                      ? 'Dùng mũi tên để sắp xếp thứ tự bài hát.'
                      : undefined
                  }
                >
                  {resolved.length === 0 ? (
                    <View style={styles.emptyInline}>
                      <Text style={[styles.emptyInlineText, { color: colors.secondaryLabel }]}>
                        Chạm các bài hát bên dưới để thêm vào danh sách.
                      </Text>
                    </View>
                  ) : (
                    resolved.map((sc, idx) => (
                      <View
                        key={sc.id}
                        style={[
                          styles.orderRow,
                          idx < resolved.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.separator,
                          },
                        ]}
                      >
                        <Text style={[styles.orderNum, { color: colors.tint }]}>{idx + 1}</Text>
                        <View style={styles.orderText}>
                          <Text
                            style={[styles.songTitleSm, { color: colors.label }]}
                            numberOfLines={1}
                          >
                            {sc.title.trim() || 'Bản nhạc chưa đặt tên'}
                          </Text>
                          <Text style={[styles.songMetaSm, { color: colors.secondaryLabel }]}>
                            {keyLabel(sc.key)} · Nhịp {sc.meter}
                          </Text>
                        </View>
                        <Pressable
                          disabled={idx === 0}
                          onPress={() => {
                            hapticSelect();
                            moveSong(editingSetlist, idx, -1);
                          }}
                          style={[styles.miniIconBtn, idx === 0 && { opacity: 0.3 }]}
                          accessibilityLabel="Đưa lên"
                        >
                          <AppIcon name="arrowUp" size={16} color={colors.label} />
                        </Pressable>
                        <Pressable
                          disabled={idx === resolved.length - 1}
                          onPress={() => {
                            hapticSelect();
                            moveSong(editingSetlist, idx, 1);
                          }}
                          style={[
                            styles.miniIconBtn,
                            idx === resolved.length - 1 && { opacity: 0.3 },
                          ]}
                          accessibilityLabel="Đưa xuống"
                        >
                          <AppIcon name="arrowDown" size={16} color={colors.label} />
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            hapticSelect();
                            toggleSongInSetlist(editingSetlist, sc.id);
                          }}
                          style={styles.miniIconBtn}
                          accessibilityLabel="Bỏ khỏi danh sách"
                        >
                          <AppIcon name="close" size={16} color={colors.danger} />
                        </Pressable>
                      </View>
                    ))
                  )}
                </GroupedSection>
              );
            })()}

            {/* Pick from Library */}
            {allScores.length > 0 ? (
              <GroupedSection title="Chọn bài từ thư viện">
                {allScores.map((sc, idx) => {
                  const chosen = editingSetlist.scoreIds.includes(sc.id);
                  return (
                    <ListRow
                      key={sc.id}
                      title={sc.title.trim() || 'Bản nhạc chưa đặt tên'}
                      subtitle={`${keyLabel(sc.key)} · Nhịp ${sc.meter}`}
                      selected={chosen}
                      isLast={idx === allScores.length - 1}
                      onPress={() => toggleSongInSetlist(editingSetlist, sc.id)}
                    />
                  );
                })}
              </GroupedSection>
            ) : null}

            <AppleButton
              label="Xóa danh sách hát"
              icon="trash"
              variant="destructive"
              onPress={() => deleteSetlistWithUndo(editingSetlist)}
            />
          </>
        ) : null}
      </Sheet>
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
  playPill: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
    maxWidth: 280,
    marginTop: spacing.sm,
  },
  inputRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: TOUCH_MIN + 4,
    justifyContent: 'center',
  },
  textInput: {
    ...typeScale.body,
  },
  emptyInline: {
    padding: spacing.lg,
  },
  emptyInlineText: {
    ...typeScale.subheadline,
  },
  orderRow: {
    minHeight: TOUCH_MIN + 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  orderNum: {
    ...typeScale.headline,
    width: 22,
    textAlign: 'center',
  },
  orderText: {
    flex: 1,
    gap: 2,
  },
  songTitleSm: {
    fontFamily: uiFonts.songTitle,
    fontSize: 16,
    lineHeight: 21,
  },
  songMetaSm: {
    ...typeScale.caption1,
  },
  miniIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
