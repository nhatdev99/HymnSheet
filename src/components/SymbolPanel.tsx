import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Articulation,
  BarlineEnd,
  BreathMark,
  DynamicLevel,
  effectiveKeyAtMeasure,
  Entry,
  findNextNotePosition,
  fitsMeasure,
  HairpinMark,
  KeySignature,
  MAJOR_KEY_OPTIONS,
  MINOR_KEY_OPTIONS,
  NavigationMark,
  Ornament,
  pitchLabel,
  Score,
  shortKeyLabel,
  VoltaEnding,
} from '../score';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  score: Score;
  measureIndex: number;
  entryIndex: number | null;
  onChangeScore: (next: Score) => void;
};

type SubGroup = 'connect' | 'expression' | 'measure';

const ARTICULATION_ITEMS: { id: Articulation; label: string }[] = [
  { id: 'staccato', label: '. Ngắt gọn' },
  { id: 'accent', label: '> Nhấn' },
  { id: 'tenuto', label: '— Giữ phách' },
  { id: 'marcato', label: '^ Nhấn sắc' },
];

const ORNAMENT_ITEMS: { id: Ornament; label: string }[] = [
  { id: 'trill', label: 'tr Láy rền' },
  { id: 'mordent', label: 'Láy ngắn' },
  { id: 'turn', label: 'Láy vòng' },
];

const BREATH_ITEMS: { id: BreathMark; label: string }[] = [
  { id: 'breath', label: ', Lấy hơi' },
  { id: 'caesura', label: '// Ngắt câu' },
];

const DYNAMIC_ITEMS: DynamicLevel[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz'];

const BARLINE_END_ITEMS: { id: BarlineEnd | undefined; label: string }[] = [
  { id: undefined, label: '| Thường' },
  { id: 'double', label: '|| Kép' },
  { id: 'repeat-end', label: ':| Đóng lặp' },
  { id: 'repeat-both', label: ':||: Lặp 2 chiều' },
  { id: 'final', label: '|] Kết bài' },
];

const VOLTA_ITEMS: { id: VoltaEnding; label: string }[] = [
  { id: '1', label: 'Khung 1.' },
  { id: '2', label: 'Khung 2.' },
  { id: '1,2', label: 'Khung 1,2.' },
];

const NAV_ITEMS: { id: NavigationMark; label: string }[] = [
  { id: 'segno', label: '𝄋 Segno' },
  { id: 'coda', label: '𝄌 Coda' },
  { id: 'fine', label: 'Fine' },
  { id: 'dc-al-fine', label: 'D.C. al Fine' },
  { id: 'dc-al-coda', label: 'D.C. al Coda' },
  { id: 'ds-al-fine', label: 'D.S. al Fine' },
  { id: 'ds-al-coda', label: 'D.S. al Coda' },
  { id: 'to-coda', label: 'To Coda' },
];

const EXPRESSION_PRESETS = ['Nhẹ nhàng', 'Mạnh mẽ', 'Chậm dần (rit.)', 'Về nhịp cũ (a tempo)'];

export function SymbolPanel({ score, measureIndex, entryIndex, onChangeScore }: Props) {
  const [group, setGroup] = useState<SubGroup>('connect');
  const [showKeyPicker, setShowKeyPicker] = useState(false);
  const [keyModeTab, setKeyModeTab] = useState<'major' | 'minor'>('major');
  const [feedback, setFeedback] = useState('');

  const measure = score.measures[measureIndex];
  const selected = entryIndex !== null ? measure?.entries[entryIndex] : undefined;
  const activeKey = effectiveKeyAtMeasure(score, measureIndex);

  function updateSelectedEntry(updater: (entry: Entry) => Entry, message?: string) {
    if (entryIndex === null || !measure || !selected) {
      setFeedback('Hãy chạm chọn một nốt hoặc dấu lặng trên khuông nhạc trước.');
      return;
    }
    const nextEntries = measure.entries.map((entry, idx) =>
      idx === entryIndex ? updater(entry) : entry,
    );
    if (!fitsMeasure(nextEntries, score.meter)) {
      setFeedback('Ô nhịp đã đầy phách, không thể đổi sang dạng này.');
      return;
    }
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx === measureIndex ? { ...m, entries: nextEntries } : m,
      ),
      updatedAt: Date.now(),
    });
    if (message) setFeedback(message);
  }

  function updateCurrentMeasure(
    patch: Partial<Score['measures'][number]>,
    message?: string,
  ) {
    if (!measure) return;
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx === measureIndex ? { ...m, ...patch } : m,
      ),
      updatedAt: Date.now(),
    });
    if (message) setFeedback(message);
  }

  function handleQuickSlurTwoNotes() {
    if (entryIndex === null || !selected || selected.pitch === null) {
      setFeedback('Hãy chạm chọn một nốt nhạc trước khi gắn dấu luyến.');
      return;
    }
    const nextNote = findNextNotePosition(score.measures, measureIndex, entryIndex);
    if (!nextNote) {
      setFeedback('Không có nốt kế tiếp để luyến sang.');
      return;
    }
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) => ({
        ...m,
        entries: m.entries.map((e, eIdx) => {
          if (mIdx === measureIndex && eIdx === entryIndex) {
            return { ...e, slur: 'start' };
          }
          if (mIdx === nextNote.measureIndex && eIdx === nextNote.entryIndex) {
            return { ...e, slur: 'end' };
          }
          return e;
        }),
      })),
      updatedAt: Date.now(),
    });
    setFeedback(
      `Đã luyến từ ${pitchLabel(selected.pitch)} sang ${pitchLabel(nextNote.entry.pitch!)}.`,
    );
  }

  function handleToggleTuplet() {
    if (entryIndex === null || !selected) {
      setFeedback('Hãy chạm chọn một nốt hoặc dấu lặng trước.');
      return;
    }
    const nextTuplet = selected.tuplet === 3 ? undefined : 3;
    updateSelectedEntry(
      e => ({ ...e, tuplet: nextTuplet }),
      nextTuplet === 3 ? 'Đã bật chùm ba (3) cho ký hiệu đang chọn.' : 'Đã tắt chùm ba (3).',
    );
  }

  function handleSetKeyChange(nextKey: KeySignature | undefined) {
    updateCurrentMeasure(
      { keyChange: nextKey },
      nextKey
        ? `Đã đổi giọng sang ${shortKeyLabel(nextKey)} từ ô nhịp ${measureIndex + 1}.`
        : `Đã bỏ đổi giọng tại ô nhịp ${measureIndex + 1}.`,
    );
    setShowKeyPicker(false);
  }

  return (
    <View style={styles.container}>
      {/* Sub-group tabs */}
      <View style={styles.subTabs}>
        {(
          [
            { id: 'connect' as SubGroup, label: 'Nối & Nhịp' },
            { id: 'expression' as SubGroup, label: 'Sắc thái' },
            { id: 'measure' as SubGroup, label: 'Ô nhịp & Lặp' },
          ]
        ).map(tab => (
          <Button
            key={tab.id}
            label={tab.label}
            selected={group === tab.id}
            compact
            onPress={() => setGroup(tab.id)}
          />
        ))}
      </View>

      {/* Selection context status */}
      <Text style={styles.contextNote}>
        {selected
          ? `Đang chọn: Ô ${measureIndex + 1} · ${selected.pitch ? pitchLabel(selected.pitch) : 'Dấu lặng'}`
          : `Đang chọn: Ô nhịp ${measureIndex + 1} (chạm vào nốt để gắn dấu lên nốt)`}
      </Text>

      {/* Group 1: Ties, Slurs & Triplets */}
      {group === 'connect' && (
        <View style={styles.sectionGroup}>
          <View style={styles.section}>
            <Text style={styles.label}>Dấu nối ngân & Dấu luyến tiếng</Text>
            <View style={styles.row}>
              <Button
                label="⌒ Nối ngân"
                selected={Boolean(selected?.tieToNext)}
                disabled={!selected || selected.pitch === null}
                compact
                onPress={() =>
                  updateSelectedEntry(
                    e => ({ ...e, tieToNext: !e.tieToNext }),
                    selected?.tieToNext ? 'Đã bỏ nối ngân.' : 'Đã bật nối ngân sang nốt kế cùng cao độ.',
                  )
                }
              />
              <Button
                label="◠ Luyến 2 nốt liền"
                tone="primary"
                disabled={!selected || selected.pitch === null}
                compact
                onPress={handleQuickSlurTwoNotes}
              />
            </View>
            <View style={styles.row}>
              <Button
                label="Mở luyến"
                selected={selected?.slur === 'start'}
                disabled={!selected || selected.pitch === null}
                compact
                onPress={() =>
                  updateSelectedEntry(
                    e => ({ ...e, slur: e.slur === 'start' ? undefined : 'start' }),
                    selected?.slur === 'start'
                      ? 'Đã bỏ điểm mở luyến.'
                      : 'Đã đánh dấu mở luyến. Chọn nốt cuối đoạn rồi bấm “Đóng luyến”.',
                  )
                }
              />
              <Button
                label="Đóng luyến"
                selected={selected?.slur === 'end'}
                disabled={!selected || selected.pitch === null}
                compact
                onPress={() =>
                  updateSelectedEntry(
                    e => ({ ...e, slur: e.slur === 'end' ? undefined : 'end' }),
                    selected?.slur === 'end' ? 'Đã bỏ điểm đóng luyến.' : 'Đã đóng vòng cung luyến.',
                  )
                }
              />
              {selected?.slur && (
                <Button
                  label="Xóa luyến"
                  danger
                  compact
                  onPress={() => updateSelectedEntry(e => ({ ...e, slur: undefined }), 'Đã xóa dấu luyến.')}
                />
              )}
            </View>
            <Text style={styles.hint}>
              Khi viết hoặc rải lời tiếng Việt, các nốt phụ bên trong dấu luyến sẽ tự bỏ qua và vẽ gạch kéo dài (___).
            </Text>
          </View>

          <View style={styles.divider} />
          <View style={styles.section}>
            <Text style={styles.label}>Chùm ba / Liên ba (3) & Đuôi móc</Text>
            <View style={styles.row}>
              <Button
                label="3 Chùm ba"
                selected={selected?.tuplet === 3}
                disabled={!selected}
                compact
                onPress={handleToggleTuplet}
              />
            </View>
            <Text style={styles.hint}>
              Các nốt móc đơn (1/8) và móc kép (1/16) trong cùng phách sẽ tự động nối chùm gọn gàng. Bật “3 Chùm ba” cho nhóm 3 nốt (hoặc lặng + 2 nốt) liên ba.
            </Text>
          </View>
        </View>
      )}

      {/* Group 2: Articulations, Fermata, Ornaments, Breath, Dynamics & Hairpins */}
      {group === 'expression' && (
        <View style={styles.sectionGroup}>
          <View style={styles.section}>
            <Text style={styles.label}>Ngân tự do & Diễn cảm trên nốt</Text>
            <View style={styles.row}>
              <Button
                label="𝄐 Ngân tự do"
                selected={Boolean(selected?.fermata)}
                disabled={!selected}
                compact
                onPress={() =>
                  updateSelectedEntry(
                    e => ({ ...e, fermata: !e.fermata }),
                    selected?.fermata ? 'Đã bỏ dấu ngân tự do.' : 'Đã thêm dấu ngân tự do (𝄐).',
                  )
                }
              />
              {ARTICULATION_ITEMS.map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={selected?.articulation === item.id}
                  disabled={!selected || selected.pitch === null}
                  compact
                  onPress={() =>
                    updateSelectedEntry(e => ({
                      ...e,
                      articulation: e.articulation === item.id ? undefined : item.id,
                    }))
                  }
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Lấy hơi & Hoa mỹ</Text>
            <View style={styles.row}>
              {BREATH_ITEMS.map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={selected?.breathAfter === item.id}
                  disabled={!selected}
                  compact
                  onPress={() =>
                    updateSelectedEntry(e => ({
                      ...e,
                      breathAfter: e.breathAfter === item.id ? undefined : item.id,
                    }))
                  }
                />
              ))}
              {ORNAMENT_ITEMS.map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={selected?.ornament === item.id}
                  disabled={!selected || selected.pitch === null}
                  compact
                  onPress={() =>
                    updateSelectedEntry(e => ({
                      ...e,
                      ornament: e.ornament === item.id ? undefined : item.id,
                    }))
                  }
                />
              ))}
            </View>
          </View>

          <View style={styles.divider} />
          <View style={styles.section}>
            <Text style={styles.label}>Cường độ (Âm lượng)</Text>
            <View style={styles.row}>
              {DYNAMIC_ITEMS.map(dyn => (
                <Button
                  key={dyn}
                  label={dyn}
                  selected={selected?.dynamic === dyn}
                  disabled={!selected}
                  compact
                  onPress={() =>
                    updateSelectedEntry(e => ({
                      ...e,
                      dynamic: e.dynamic === dyn ? undefined : dyn,
                    }))
                  }
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Mạnh dần / Nhẹ dần</Text>
            <View style={styles.row}>
              {(
                [
                  { id: 'cresc-start' as HairpinMark, label: '< Mạnh dần' },
                  { id: 'dim-start' as HairpinMark, label: '> Nhẹ dần' },
                  { id: 'end' as HairpinMark, label: 'Kết thúc < / >' },
                ]
              ).map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={selected?.hairpin === item.id}
                  disabled={!selected}
                  compact
                  onPress={() =>
                    updateSelectedEntry(e => ({
                      ...e,
                      hairpin: e.hairpin === item.id ? undefined : item.id,
                    }))
                  }
                />
              ))}
            </View>
          </View>
        </View>
      )}

      {/* Group 3: Barlines, Voltas, Navigation, Mid-song Key Change & Expression Text */}
      {group === 'measure' && (
        <View style={styles.sectionGroup}>
          <View style={styles.section}>
            <Text style={styles.label}>Vạch nhịp & Lặp lại (Ô nhịp {measureIndex + 1})</Text>
            <View style={styles.row}>
              <Button
                label="|: Mở lặp đầu ô"
                selected={measure?.barlineStart === 'repeat-start'}
                compact
                onPress={() =>
                  updateCurrentMeasure({
                    barlineStart:
                      measure?.barlineStart === 'repeat-start' ? undefined : 'repeat-start',
                  })
                }
              />
            </View>
            <View style={styles.row}>
              {BARLINE_END_ITEMS.map(item => (
                <Button
                  key={item.id ?? 'single'}
                  label={item.label}
                  selected={measure?.barlineEnd === item.id}
                  compact
                  onPress={() => updateCurrentMeasure({ barlineEnd: item.id })}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Khung kết lặp lại (1. / 2.)</Text>
            <View style={styles.row}>
              {VOLTA_ITEMS.map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={measure?.ending === item.id}
                  compact
                  onPress={() =>
                    updateCurrentMeasure({
                      ending: measure?.ending === item.id ? undefined : item.id,
                    })
                  }
                />
              ))}
            </View>
          </View>

          <View style={styles.divider} />
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>
                Đổi giọng giữa bài (đang là {shortKeyLabel(activeKey)})
              </Text>
              <Button
                label={
                  measure?.keyChange
                    ? `Giọng mới: ${shortKeyLabel(measure.keyChange)}`
                    : showKeyPicker
                      ? 'Đóng'
                      : 'Đổi giọng từ ô này'
                }
                selected={Boolean(measure?.keyChange) || showKeyPicker}
                compact
                onPress={() => setShowKeyPicker(prev => !prev)}
              />
            </View>
            {showKeyPicker && (
              <View style={styles.keyPickerBox}>
                <View style={styles.row}>
                  <Button
                    label="Trưởng (Major)"
                    selected={keyModeTab === 'major'}
                    compact
                    onPress={() => setKeyModeTab('major')}
                  />
                  <Button
                    label="Thứ (Minor)"
                    selected={keyModeTab === 'minor'}
                    compact
                    onPress={() => setKeyModeTab('minor')}
                  />
                  {measure?.keyChange && (
                    <Button
                      label="Bỏ đổi giọng"
                      danger
                      compact
                      onPress={() => handleSetKeyChange(undefined)}
                    />
                  )}
                </View>
                <View style={styles.row}>
                  {(keyModeTab === 'major' ? MAJOR_KEY_OPTIONS : MINOR_KEY_OPTIONS).map(k => (
                    <Button
                      key={`${k.fifths}-${k.mode}`}
                      label={shortKeyLabel(k)}
                      selected={
                        measure?.keyChange?.fifths === k.fifths &&
                        measure?.keyChange?.mode === k.mode
                      }
                      compact
                      onPress={() => handleSetKeyChange(k)}
                    />
                  ))}
                </View>
              </View>
            )}
          </View>

          <View style={styles.divider} />
          <View style={styles.section}>
            <Text style={styles.label}>Dấu nhảy đoạn</Text>
            <View style={styles.row}>
              {NAV_ITEMS.map(item => (
                <Button
                  key={item.id}
                  label={item.label}
                  selected={measure?.navigation === item.id}
                  compact
                  onPress={() =>
                    updateCurrentMeasure({
                      navigation: measure?.navigation === item.id ? undefined : item.id,
                    })
                  }
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Ghi chú sắc thái (tùy chọn)</Text>
            <TextInput
              accessibilityLabel="Ghi chú sắc thái ô nhịp"
              value={measure?.expression ?? ''}
              onChangeText={text =>
                updateCurrentMeasure({ expression: text || undefined })
              }
              placeholder="VD: Nhẹ nhàng, rit., a tempo..."
              placeholderTextColor={p.muted}
              style={styles.input}
            />
            <View style={styles.row}>
              {EXPRESSION_PRESETS.map(preset => (
                <Button
                  key={preset}
                  label={preset}
                  selected={measure?.expression === preset}
                  compact
                  onPress={() =>
                    updateCurrentMeasure({
                      expression: measure?.expression === preset ? undefined : preset,
                    })
                  }
                />
              ))}
            </View>
          </View>
        </View>
      )}

      {feedback ? (
        <Text accessibilityLiveRegion="polite" style={styles.feedback}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  subTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  contextNote: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  sectionGroup: {
    gap: 10,
  },
  section: {
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  hint: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 11.5,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: p.border,
    marginVertical: 2,
  },
  keyPickerBox: {
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 10,
    padding: 8,
    gap: 8,
  },
  input: {
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontFamily: fonts.body,
    fontSize: 13,
    color: p.ink,
  },
  feedback: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 17,
  },
});
