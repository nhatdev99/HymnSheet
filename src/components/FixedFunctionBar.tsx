import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Accidental,
  applySuggestedChords,
  BaseDuration,
  canDotDuration,
  ChordDensity,
  ChordStyle,
  DURATIONS,
  effectiveKeyAtMeasure,
  Entry,
  findNextLyricPosition,
  findNextNotePosition,
  findPreviousNotePosition,
  fitsMeasure,
  MAX_VERSES,
  Score,
  shortKeyLabel,
  suggestChordsForMeasure,
  transposeScore,
} from '../score';
import { fonts, palette as p } from '../theme';
import type { SheetViewMode } from './ScoreSheet';

export type InspectorTab = 'notes' | 'lyrics' | 'chords' | 'symbols';
type IoniconName = keyof typeof Ionicons.glyphMap;

type Props = {
  score: Score;
  wide: boolean;
  activeTab: InspectorTab;
  viewMode: SheetViewMode;
  drawerOpen: boolean;
  measureIndex: number;
  entryIndex: number | null;
  selected: Entry | undefined;
  duration: BaseDuration;
  dotted: boolean;
  accidental: Accidental;
  activeVerse: number;
  chordStyle?: ChordStyle;
  chordDensity?: ChordDensity;
  onChangeTab: (tab: InspectorTab) => void;
  onToggleDrawer: () => void;
  onToggleViewMode: () => void;
  onChooseDuration: (value: BaseDuration) => void;
  onToggleDotted: () => void;
  onChooseAccidental: (value: Accidental) => void;
  onPutRest: () => void;
  onToggleTie: () => void;
  onDeleteEntry: () => void;
  onAddMeasure: () => void;
  onChangeActiveVerse: (verse: number) => void;
  onSelectPosition: (measureIndex: number, entryIndex: number) => void;
  onChangeScore: (next: Score) => void;
};

type ChipProps = {
  label: string;
  icon?: IoniconName;
  iconRight?: IoniconName;
  onPress: () => void;
  active?: boolean;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
};

function BarChip({
  label,
  icon,
  iconRight,
  onPress,
  active,
  primary,
  danger,
  disabled,
  accessibilityLabel,
}: ChipProps) {
  const iconColor = primary
    ? p.darkText
    : danger
      ? p.danger
      : active
        ? p.accent
        : p.ink;

  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...(active !== undefined ? { selected: active } : {}),
        ...(disabled ? { disabled: true } : {}),
      }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        primary && styles.chipPrimary,
        danger && styles.chipDanger,
        disabled && styles.chipDisabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon && <Ionicons name={icon} size={13.5} color={iconColor} />}
      {label ? (
        <Text
          numberOfLines={1}
          style={[
            styles.chipText,
            active && styles.chipTextActive,
            primary && styles.chipTextPrimary,
            danger && styles.chipTextDanger,
          ]}
        >
          {label}
        </Text>
      ) : null}
      {iconRight && <Ionicons name={iconRight} size={13.5} color={iconColor} />}
    </Pressable>
  );
}

export function FixedFunctionBar({
  score,
  wide,
  activeTab,
  viewMode,
  drawerOpen,
  measureIndex,
  entryIndex,
  selected,
  duration,
  dotted,
  accidental,
  activeVerse,
  chordStyle = 'expressive',
  chordDensity = 'auto',
  onChangeTab,
  onToggleDrawer,
  onToggleViewMode,
  onChooseDuration,
  onToggleDotted,
  onChooseAccidental,
  onPutRest,
  onToggleTie,
  onDeleteEntry,
  onAddMeasure,
  onChangeActiveVerse,
  onSelectPosition,
  onChangeScore,
}: Props) {
  const activeDuration = selected ? selected.duration : duration;
  const activeDotted = selected ? Boolean(selected.dotted) : dotted;
  const activeAlter: Accidental = selected?.pitch ? selected.pitch.alter : accidental;
  const canDot = canDotDuration(activeDuration);

  const measure = score.measures[measureIndex];
  const activeKey = effectiveKeyAtMeasure(score, measureIndex);
  const targetChordEntryIndex = entryIndex !== null ? entryIndex : measure?.entries.length ? 0 : null;
  const targetChordEntry =
    targetChordEntryIndex !== null ? measure?.entries[targetChordEntryIndex] : undefined;

  const quickChords = useMemo(
    () =>
      activeTab === 'chords'
        ? suggestChordsForMeasure(score, measureIndex, chordStyle, chordDensity, targetChordEntryIndex)
        : [],
    [activeTab, score, measureIndex, chordStyle, chordDensity, targetChordEntryIndex],
  );

  function handleQuickTranspose(semitones: -1 | 1) {
    const res = transposeScore(score, semitones);
    onChangeScore(res.score);
  }

  function handleQuickSuggestChords() {
    const res = applySuggestedChords(score, {
      style: chordStyle,
      density: chordDensity,
      overwriteExisting: false,
    });
    onChangeScore(res.score);
  }

  function handleApplyQuickChord(symbol: string | undefined) {
    if (targetChordEntryIndex === null || !measure) return;
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx !== measureIndex
          ? m
          : {
              ...m,
              entries: m.entries.map((e, eIdx) =>
                eIdx !== targetChordEntryIndex ? e : { ...e, chord: symbol },
              ),
            },
      ),
      updatedAt: Date.now(),
    });
  }

  function patchSelectedEntry(updater: (entry: Entry) => Entry) {
    if (entryIndex === null || !measure || !selected) return;
    const nextEntries = measure.entries.map((e, eIdx) =>
      eIdx === entryIndex ? updater(e) : e,
    );
    if (!fitsMeasure(nextEntries, score.meter)) return;
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx === measureIndex ? { ...m, entries: nextEntries } : m,
      ),
      updatedAt: Date.now(),
    });
  }

  function patchCurrentMeasure(patch: Partial<Score['measures'][number]>) {
    if (!measure) return;
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx === measureIndex ? { ...m, ...patch } : m,
      ),
      updatedAt: Date.now(),
    });
  }

  function handleQuickSlurTwo() {
    if (entryIndex === null || !selected?.pitch) return;
    const nextNote = findNextNotePosition(score.measures, measureIndex, entryIndex);
    if (!nextNote) return;
    onChangeScore({
      ...score,
      measures: score.measures.map((m, mIdx) => ({
        ...m,
        entries: m.entries.map((e, eIdx) => {
          if (mIdx === measureIndex && eIdx === entryIndex) return { ...e, slur: 'start' };
          if (mIdx === nextNote.measureIndex && eIdx === nextNote.entryIndex) return { ...e, slur: 'end' };
          return e;
        }),
      })),
      updatedAt: Date.now(),
    });
  }

  function handlePrevNote() {
    const startIdx = entryIndex === null ? (measure?.entries.length ?? 0) : entryIndex;
    const prev = findPreviousNotePosition(score.measures, measureIndex, startIdx);
    if (prev) onSelectPosition(prev.measureIndex, prev.entryIndex);
  }

  function handleNextLyricNote() {
    const startIdx = entryIndex === null ? -1 : entryIndex;
    const next = findNextLyricPosition(score.measures, measureIndex, startIdx);
    if (next) onSelectPosition(next.measureIndex, next.entryIndex);
  }

  function handleAddVerse() {
    if (score.verseCount >= MAX_VERSES) return;
    const nextCount = score.verseCount + 1;
    onChangeScore({ ...score, verseCount: nextCount, updatedAt: Date.now() });
    onChangeActiveVerse(nextCount - 1);
  }

  function handleSelectTab(tab: InspectorTab) {
    if (!wide && tab === activeTab) {
      onToggleDrawer();
      return;
    }
    onChangeTab(tab);
  }

  return (
    <View style={styles.outer} testID="fixed-function-bar">
      <View style={styles.inner}>
        {/* Row 1: Contextual Quick Action Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.contextStrip}
        >
          {activeTab === 'notes' && (
            <>
              {DURATIONS.map(item => (
                <BarChip
                  key={item.ticks}
                  label={item.short}
                  accessibilityLabel={`Trường độ ${item.name}`}
                  active={activeDuration === item.ticks}
                  onPress={() => onChooseDuration(item.ticks)}
                />
              ))}
              <View style={styles.sep} />
              <BarChip
                label="· Dôi"
                accessibilityLabel="Chấm dôi"
                active={activeDotted}
                disabled={!canDot}
                onPress={onToggleDotted}
              />
              <BarChip
                label="♭"
                accessibilityLabel="Dấu giáng"
                active={activeAlter === -1}
                onPress={() => onChooseAccidental(-1)}
              />
              <BarChip
                label="♮"
                accessibilityLabel="Dấu bình"
                active={activeAlter === 0}
                onPress={() => onChooseAccidental(0)}
              />
              <BarChip
                label="♯"
                accessibilityLabel="Dấu thăng"
                active={activeAlter === 1}
                onPress={() => onChooseAccidental(1)}
              />
              <View style={styles.sep} />
              <BarChip
                label="Lặng"
                active={selected?.pitch === null}
                onPress={onPutRest}
              />
              <BarChip
                label="Nối"
                accessibilityLabel="Nối ngân sang nốt kế"
                active={Boolean(selected?.tieToNext)}
                disabled={!selected || selected.pitch === null}
                onPress={onToggleTie}
              />
              {selected && <BarChip label="Xóa" icon="trash-outline" danger onPress={onDeleteEntry} />}
            </>
          )}

          {activeTab === 'lyrics' && (
            <>
              {Array.from({ length: score.verseCount }, (_, vIdx) => (
                <BarChip
                  key={vIdx}
                  label={`Lời ${vIdx + 1}`}
                  active={activeVerse === vIdx}
                  onPress={() => onChangeActiveVerse(vIdx)}
                />
              ))}
              {score.verseCount < MAX_VERSES && (
                <BarChip label="Lời" icon="add" onPress={handleAddVerse} />
              )}
              <View style={styles.sep} />
              <BarChip label="Nốt trước" icon="chevron-back" onPress={handlePrevNote} />
              <BarChip label="Nốt tiếp" iconRight="chevron-forward" primary onPress={handleNextLyricNote} />
            </>
          )}

          {activeTab === 'chords' && (
            <>
              <BarChip label="Gợi ý trống" icon="sparkles-outline" primary onPress={handleQuickSuggestChords} />
              <View style={styles.sep} />
              {quickChords.map(item => (
                <BarChip
                  key={item.symbol}
                  label={item.symbol}
                  active={targetChordEntry?.chord === item.symbol}
                  disabled={targetChordEntryIndex === null}
                  accessibilityLabel={`Gắn hợp âm gợi ý ${item.symbol}`}
                  onPress={() => handleApplyQuickChord(item.symbol)}
                />
              ))}
              {targetChordEntry?.chord && (
                <BarChip
                  label="Xóa hợp âm"
                  icon="trash-outline"
                  danger
                  onPress={() => handleApplyQuickChord(undefined)}
                />
              )}
            </>
          )}

          {activeTab === 'symbols' && (
            <>
              <BarChip
                label="⌒ Nối"
                active={Boolean(selected?.tieToNext)}
                disabled={!selected || selected.pitch === null}
                onPress={onToggleTie}
              />
              <BarChip
                label="◠ Luyến 2"
                primary
                disabled={!selected || selected.pitch === null}
                onPress={handleQuickSlurTwo}
              />
              <BarChip
                label="3 Chùm ba"
                active={selected?.tuplet === 3}
                disabled={!selected}
                onPress={() =>
                  patchSelectedEntry(e => ({ ...e, tuplet: e.tuplet === 3 ? undefined : 3 }))
                }
              />
              <View style={styles.sep} />
              <BarChip
                label="𝄐 Ngân"
                active={Boolean(selected?.fermata)}
                disabled={!selected}
                onPress={() => patchSelectedEntry(e => ({ ...e, fermata: !e.fermata }))}
              />
              <BarChip
                label=". Ngắt"
                active={selected?.articulation === 'staccato'}
                disabled={!selected || selected.pitch === null}
                onPress={() =>
                  patchSelectedEntry(e => ({
                    ...e,
                    articulation: e.articulation === 'staccato' ? undefined : 'staccato',
                  }))
                }
              />
              <BarChip
                label="> Nhấn"
                active={selected?.articulation === 'accent'}
                disabled={!selected || selected.pitch === null}
                onPress={() =>
                  patchSelectedEntry(e => ({
                    ...e,
                    articulation: e.articulation === 'accent' ? undefined : 'accent',
                  }))
                }
              />
              <BarChip
                label=", Hơi"
                active={selected?.breathAfter === 'breath'}
                disabled={!selected}
                onPress={() =>
                  patchSelectedEntry(e => ({
                    ...e,
                    breathAfter: e.breathAfter === 'breath' ? undefined : 'breath',
                  }))
                }
              />
              <View style={styles.sep} />
              <BarChip
                label="|:"
                accessibilityLabel="Mở lặp lại"
                active={measure?.barlineStart === 'repeat-start'}
                onPress={() =>
                  patchCurrentMeasure({
                    barlineStart:
                      measure?.barlineStart === 'repeat-start' ? undefined : 'repeat-start',
                  })
                }
              />
              <BarChip
                label=":|"
                accessibilityLabel="Đóng lặp lại"
                active={measure?.barlineEnd === 'repeat-end'}
                onPress={() =>
                  patchCurrentMeasure({
                    barlineEnd: measure?.barlineEnd === 'repeat-end' ? undefined : 'repeat-end',
                  })
                }
              />
              <BarChip
                label="||"
                accessibilityLabel="Vạch kép"
                active={measure?.barlineEnd === 'double'}
                onPress={() =>
                  patchCurrentMeasure({
                    barlineEnd: measure?.barlineEnd === 'double' ? undefined : 'double',
                  })
                }
              />
              <BarChip
                label="1."
                accessibilityLabel="Khung lặp 1"
                active={measure?.ending === '1'}
                onPress={() =>
                  patchCurrentMeasure({ ending: measure?.ending === '1' ? undefined : '1' })
                }
              />
              <BarChip
                label="2."
                accessibilityLabel="Khung lặp 2"
                active={measure?.ending === '2'}
                onPress={() =>
                  patchCurrentMeasure({ ending: measure?.ending === '2' ? undefined : '2' })
                }
              />
            </>
          )}

          <View style={styles.sep} />
          <BarChip
            label="-½"
            accessibilityLabel="Hạ nửa cung"
            onPress={() => handleQuickTranspose(-1)}
          />
          <View style={styles.keyPill}>
            <Text style={styles.keyPillText}>{shortKeyLabel(activeKey)}</Text>
          </View>
          <BarChip
            label="+½"
            accessibilityLabel="Nâng nửa cung"
            onPress={() => handleQuickTranspose(1)}
          />
        </ScrollView>

        {/* Row 2: Primary Dock Navigation & Persistent Utilities with Ionicons */}
        <View style={styles.dockRow}>
          <View style={styles.modeGroup}>
            {(
              [
                { id: 'notes' as InspectorTab, label: wide ? 'Nốt nhạc' : 'Nốt', icon: 'musical-note-outline' as IoniconName },
                { id: 'lyrics' as InspectorTab, label: 'Lời', icon: 'text-outline' as IoniconName },
                { id: 'chords' as InspectorTab, label: 'Hợp âm', icon: 'musical-notes-outline' as IoniconName },
                { id: 'symbols' as InspectorTab, label: 'Ký hiệu', icon: 'sparkles-outline' as IoniconName },
              ]
            ).map(tab => {
              const isSelected = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => handleSelectTab(tab.id)}
                  style={({ pressed }) => [
                    styles.dockTab,
                    !wide && styles.dockTabCompact,
                    isSelected && styles.dockTabActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={wide ? 14 : 14}
                    color={isSelected ? p.gold : p.muted}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.dockTabText,
                      !wide && styles.dockTabTextCompact,
                      isSelected && styles.dockTabTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.utilityGroup}>
            <BarChip
              label={wide ? (viewMode === 'system' ? '1 ô' : 'Nối tiếp') : ''}
              icon={viewMode === 'system' ? 'expand-outline' : 'contract-outline'}
              active={viewMode === 'focus'}
              accessibilityLabel={
                viewMode === 'system' ? 'Chuyển sang phóng to 1 ô nhịp' : 'Chuyển sang khuông nối tiếp'
              }
              onPress={onToggleViewMode}
            />
            <BarChip
              label={wide ? 'Ô nhịp' : 'Ô'}
              icon="add"
              primary
              accessibilityLabel="Thêm ô nhịp mới"
              onPress={onAddMeasure}
            />
            {!wide && (
              <BarChip
                label=""
                icon={drawerOpen ? 'chevron-down' : 'chevron-up'}
                active={drawerOpen}
                accessibilityLabel={drawerOpen ? 'Thu gọn bảng công cụ chi tiết' : 'Mở bảng công cụ chi tiết'}
                onPress={onToggleDrawer}
              />
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    backgroundColor: p.paper,
    borderTopWidth: 1,
    borderColor: '#cdd9ce',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    shadowColor: '#123830',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 10,
  },
  inner: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
    gap: 8,
  },
  contextStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  sep: {
    width: 1,
    height: 22,
    backgroundColor: p.border,
    marginHorizontal: 2,
  },
  keyPill: {
    minHeight: 32,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPillText: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  dockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  modeGroup: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: p.input,
    borderRadius: 11,
    padding: 2,
    borderWidth: 1,
    borderColor: p.border,
    gap: 2,
    maxWidth: 460,
  },
  dockTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 3,
  },
  dockTabCompact: {
    flexDirection: 'column',
    gap: 1,
    paddingVertical: 3,
    paddingHorizontal: 1,
  },
  dockTabActive: {
    backgroundColor: p.dark,
  },
  dockTabIcon: {
    fontSize: 12.5,
    fontFamily: fonts.strong,
    color: p.muted,
  },
  dockTabText: {
    fontSize: 11.2,
    fontFamily: fonts.strong,
    color: p.ink,
  },
  dockTabTextCompact: {
    fontSize: 9.8,
    lineHeight: 12,
  },
  dockTabTextActive: {
    color: p.gold,
  },
  utilityGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chip: {
    minHeight: 34,
    minWidth: 32,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.paper,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chipActive: {
    borderColor: p.accent,
    backgroundColor: p.accentSoft,
  },
  chipPrimary: {
    borderColor: p.accent,
    backgroundColor: p.accent,
  },
  chipDanger: {
    borderColor: '#ecc6c8',
    backgroundColor: '#fcebec',
  },
  chipDisabled: {
    opacity: 0.4,
  },
  chipText: {
    fontSize: 12,
    fontFamily: fonts.strong,
    color: p.ink,
    lineHeight: 16,
  },
  chipTextActive: {
    color: p.accent,
  },
  chipTextPrimary: {
    color: '#ffffff',
  },
  chipTextDanger: {
    color: p.danger,
  },
  pressed: {
    opacity: 0.72,
  },
});
