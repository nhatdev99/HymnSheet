import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { keyLabel, Score } from '../score';
import { createSetlist, resolveSetlistScores, Setlist } from '../services/performanceStorage';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  scores: Score[];
  setlists: Setlist[];
  onChangeSetlists: (next: Setlist[]) => void;
  onStartSetlist: (setlist: Setlist) => void;
};

export function SetlistManager({
  scores,
  setlists,
  onChangeSetlists,
  onStartSetlist,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftIds, setDraftIds] = useState<string[]>([]);

  const isEditing = editingId !== null;

  function beginCreate() {
    setEditingId('__new__');
    setDraftName('');
    setDraftIds([]);
  }

  function beginEdit(item: Setlist) {
    setEditingId(item.id);
    setDraftName(item.name);
    // Keep only scores still in library
    const validIds = resolveSetlistScores(scores, item.scoreIds).map(s => s.id);
    setDraftIds(validIds);
  }

  function cancelEdit() {
    setEditingId(null);
    setDraftName('');
    setDraftIds([]);
  }

  function saveEdit() {
    const cleanName = draftName.trim() || 'Danh sách bài diễn';
    if (editingId === '__new__') {
      const created = createSetlist(cleanName, draftIds);
      onChangeSetlists([created, ...setlists]);
    } else if (editingId) {
      onChangeSetlists(
        setlists.map(item =>
          item.id === editingId
            ? { ...item, name: cleanName, scoreIds: draftIds, updatedAt: Date.now() }
            : item,
        ),
      );
    }
    cancelEdit();
  }

  function deleteSetlist(id: string) {
    onChangeSetlists(setlists.filter(item => item.id !== id));
    if (editingId === id) cancelEdit();
  }

  function addSongToDraft(scoreId: string) {
    setDraftIds(prev => [...prev, scoreId]);
  }

  function removeSongAt(index: number) {
    setDraftIds(prev => prev.filter((_, idx) => idx !== index));
  }

  function moveSong(index: number, delta: -1 | 1) {
    setDraftIds(prev => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  const scoreById = new Map(scores.map(s => [s.id, s]));

  return (
    <View style={styles.section} testID="setlist-manager">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.heading}>
            Danh sách bài diễn
          </Text>
          <Text style={styles.sub}>
            Xếp sẵn thứ tự các bài cho buổi tập hoặc buổi diễn để chuyển bài liên tục.
          </Text>
        </View>
        {!isEditing && (
          <Button
            label="+ Tạo danh sách"
            compact
            tone="primary"
            disabled={scores.length === 0}
            onPress={beginCreate}
          />
        )}
      </View>

      {isEditing && (
        <View style={styles.editorCard}>
          <View style={styles.editorHeader}>
            <Text style={styles.editorTitle}>
              {editingId === '__new__' ? 'Tạo danh sách bài diễn' : 'Sửa danh sách bài diễn'}
            </Text>
            <Button label="Hủy" tone="ghost" compact onPress={cancelEdit} />
          </View>

          <Text style={styles.fieldLabel}>Tên danh sách</Text>
          <TextInput
            accessibilityLabel="Tên danh sách bài diễn"
            placeholder="VD: Lễ Chúa Nhật, Tập ca đoàn tối thứ 5..."
            placeholderTextColor={p.muted}
            value={draftName}
            onChangeText={setDraftName}
            maxLength={60}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>
            Thứ tự bài đã chọn ({draftIds.length} bài)
          </Text>
          {draftIds.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                Chạm vào các bài bên dưới để thêm vào danh sách theo đúng thứ tự trình diễn.
              </Text>
            </View>
          ) : (
            <View style={styles.selectedList}>
              {draftIds.map((id, idx) => {
                const item = scoreById.get(id);
                if (!item) return null;
                return (
                  <View key={`${id}-${idx}`} style={styles.selectedRow}>
                    <View style={styles.orderBadge}>
                      <Text style={styles.orderBadgeText}>{idx + 1}</Text>
                    </View>
                    <View style={styles.songInfo}>
                      <Text numberOfLines={1} style={styles.songTitle}>
                        {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                      </Text>
                      <Text style={styles.songMeta}>
                        {keyLabel(item.key)} · {item.meter}
                      </Text>
                    </View>
                    <View style={styles.rowBtns}>
                      <Button
                        label="↑"
                        compact
                        tone="ghost"
                        disabled={idx === 0}
                        accessibilityLabel="Đưa bài lên trên"
                        onPress={() => moveSong(idx, -1)}
                      />
                      <Button
                        label="↓"
                        compact
                        tone="ghost"
                        disabled={idx === draftIds.length - 1}
                        accessibilityLabel="Đưa bài xuống dưới"
                        onPress={() => moveSong(idx, 1)}
                      />
                      <Button
                        label="×"
                        compact
                        tone="ghost"
                        danger
                        accessibilityLabel="Bỏ bài khỏi danh sách"
                        onPress={() => removeSongAt(idx)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <Text style={styles.fieldLabel}>Thêm bài từ Thư viện</Text>
          <View style={styles.pickerList}>
            {scores.map(item => {
              const countInDraft = draftIds.filter(id => id === item.id).length;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => addSongToDraft(item.id)}
                  style={({ pressed }) => [styles.pickerRow, pressed && styles.pressed]}
                >
                  <View style={styles.songInfo}>
                    <Text numberOfLines={1} style={styles.songTitle}>
                      {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                    </Text>
                    <Text style={styles.songMeta}>
                      {keyLabel(item.key)} · {item.meter} · {item.measures.length} ô
                    </Text>
                  </View>
                  <View style={styles.addChip}>
                    <Text style={styles.addChipText}>
                      {countInDraft > 0 ? `+ Thêm (${countInDraft})` : '+ Thêm'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.saveFooter}>
            <Button label="Hủy" tone="ghost" onPress={cancelEdit} />
            <Button
              label="Lưu danh sách"
              tone="primary"
              disabled={draftIds.length === 0}
              onPress={saveEdit}
            />
          </View>
        </View>
      )}

      {!isEditing && setlists.length > 0 && (
        <View style={styles.list}>
          {setlists.map(item => {
            const resolved = resolveSetlistScores(scores, item.scoreIds);
            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardMain}>
                  <Text numberOfLines={1} style={styles.cardTitle}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.cardMeta}>
                    {resolved.length} bài
                    {resolved.length > 0
                      ? ` · ${resolved
                          .slice(0, 3)
                          .map(s => s.title.trim() || 'Chưa đặt tên')
                          .join(', ')}${resolved.length > 3 ? '…' : ''}`
                      : ' (chưa có bài nào)'}
                  </Text>
                </View>
                <View style={styles.cardActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={resolved.length === 0}
                    onPress={() => onStartSetlist(item)}
                    style={({ pressed }) => [
                      styles.playBtn,
                      resolved.length === 0 && styles.playBtnDisabled,
                      pressed && resolved.length > 0 && styles.pressed,
                    ]}
                  >
                    <Ionicons name="play" size={14} color="#fffefa" />
                    <Text style={styles.playBtnText}>Trình diễn</Text>
                  </Pressable>
                  <Button label="Sửa" tone="ghost" compact onPress={() => beginEdit(item)} />
                  <Button
                    label="Xóa"
                    tone="ghost"
                    danger
                    compact
                    onPress={() => deleteSetlist(item.id)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerText: {
    flex: 1,
    minWidth: 200,
    gap: 2,
  },
  heading: {
    color: p.ink,
    fontFamily: fonts.display,
    fontSize: 21,
  },
  sub: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 18,
  },
  list: {
    gap: 8,
  },
  card: {
    backgroundColor: p.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardMain: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  cardTitle: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
  },
  cardMeta: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12.5,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  editorCard: {
    backgroundColor: p.paper,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: p.border,
    padding: 14,
    gap: 10,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  editorTitle: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
  },
  fieldLabel: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
    marginTop: 2,
  },
  input: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.input,
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  emptyBox: {
    backgroundColor: p.input,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    padding: 12,
  },
  emptyText: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 18,
  },
  selectedList: {
    gap: 6,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: p.accentSoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  orderBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: p.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBadgeText: {
    color: '#fffefa',
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  songInfo: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  songTitle: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 13.5,
  },
  songMeta: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 11.5,
  },
  rowBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  pickerList: {
    gap: 6,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: p.input,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pressed: {
    opacity: 0.78,
  },
  playBtn: {
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: p.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  playBtnDisabled: {
    opacity: 0.4,
  },
  playBtnText: {
    color: '#fffefa',
    fontFamily: fonts.strong,
    fontSize: 12.5,
  },
  addChip: {
    backgroundColor: p.paper,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  addChipText: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  saveFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
});
