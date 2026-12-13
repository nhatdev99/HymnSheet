import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  formatBeatCount,
  getCarriedTiePitch,
  measureLength,
  Pitch,
  Score,
} from '../score';
import { Staff } from '../Staff';
import { fonts, palette } from '../theme';

export type SheetViewMode = 'system' | 'focus';

type Props = {
  score: Score;
  viewMode: SheetViewMode;
  activeMeasure: number;
  selectedEntry: number | null;
  activeVerse?: number;
  readOnly?: boolean;
  onSelectMeasure?: (measureIndex: number) => void;
  onSelectEntry?: (measureIndex: number, entryIndex: number) => void;
  onSelectChord?: (measureIndex: number, entryIndex: number) => void;
  onAddNote?: (measureIndex: number, pitch: Pitch) => void;
};

export function ScoreSheet({
  score,
  viewMode,
  activeMeasure,
  selectedEntry,
  activeVerse,
  readOnly = false,
  onSelectMeasure,
  onSelectEntry,
  onSelectChord,
  onAddNote,
}: Props) {
  const { width } = useWindowDimensions();
  const measuresPerRow = width >= 1040 ? 4 : width >= 680 ? 3 : width >= 520 ? 2 : 1;

  if (viewMode === 'focus' && !readOnly) {
    const measure = score.measures[activeMeasure];
    if (!measure) return null;
    const isPickup = Boolean(score.pickup && activeMeasure === 0);
    const displayNum = score.pickup ? activeMeasure : activeMeasure + 1;
    const carriedTie = getCarriedTiePitch(score.measures, activeMeasure);

    return (
      <View style={[styles.focusCard, styles.activeHighlight]}>
        <View style={styles.focusHeader}>
          <View style={styles.focusTitleRow}>
            <Text style={styles.measureLabel}>
              {isPickup ? 'Ô nhịp lấy đà' : `Ô nhịp ${displayNum}`}
            </Text>
            {measure.section ? (
              <View style={styles.sectionChip}>
                <Text style={styles.sectionChipText}>{measure.section}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.meta}>
            {formatBeatCount(measureLength(measure.entries), score.meter)}
          </Text>
        </View>

        <Staff
          entries={measure.entries}
          meter={score.meter}
          keySignature={score.key}
          verseCount={score.verseCount}
          selectedEntry={selectedEntry}
          activeVerse={activeVerse}
          showClef
          showKeySignature
          showMeter
          showVerseNumbers
          isLastMeasure={activeMeasure === score.measures.length - 1}
          isPickup={isPickup}
          carriedTiePitch={carriedTie}
          onAdd={pitch => onAddNote?.(activeMeasure, pitch)}
          onSelect={entryIdx => onSelectEntry?.(activeMeasure, entryIdx)}
          onSelectChord={entryIdx => onSelectChord?.(activeMeasure, entryIdx)}
        />

        {measure.entries.length === 0 && (
          <Text style={styles.hint}>
            Chạm trực tiếp lên khuông nhạc hoặc chọn nút cao độ để đặt nốt.
          </Text>
        )}
      </View>
    );
  }

  // Continuous multi-measure system rows
  const rows: number[][] = [];
  for (let i = 0; i < score.measures.length; i += measuresPerRow) {
    const row: number[] = [];
    for (let j = i; j < Math.min(score.measures.length, i + measuresPerRow); j++) {
      row.push(j);
    }
    rows.push(row);
  }

  return (
    <View style={styles.sheetContainer}>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.systemRow}>
          {row.map((mIdx, colIdx) => {
            const measure = score.measures[mIdx];
            const isFirstInRow = colIdx === 0;
            const isFirstInScore = mIdx === 0;
            const isLastInScore = mIdx === score.measures.length - 1;
            const isPickup = Boolean(score.pickup && mIdx === 0);
            const isActive = !readOnly && mIdx === activeMeasure;
            const displayNum = score.pickup ? mIdx : mIdx + 1;
            const carriedTie = getCarriedTiePitch(score.measures, mIdx);

            // Give the first measure in each row extra flex weight to compensate for clef + key signature + meter
            const flexWeight = isFirstInRow ? 1.55 : 1;

            return (
              <Pressable
                key={mIdx}
                disabled={readOnly}
                onPress={() => onSelectMeasure?.(mIdx)}
                style={[
                  styles.systemCell,
                  { flex: flexWeight },
                  isActive && styles.systemCellActive,
                ]}
              >
                <Staff
                  entries={measure.entries}
                  meter={score.meter}
                  keySignature={score.key}
                  verseCount={score.verseCount}
                  selectedEntry={isActive ? selectedEntry : null}
                  activeVerse={activeVerse}
                  showClef={isFirstInRow}
                  showKeySignature={isFirstInRow}
                  showMeter={isFirstInScore}
                  showVerseNumbers={isFirstInRow}
                  isLastMeasure={isLastInScore}
                  isPickup={isPickup}
                  sectionLabel={measure.section}
                  measureNumber={displayNum}
                  carriedTiePitch={carriedTie}
                  compact
                  onAdd={
                    readOnly
                      ? undefined
                      : pitch => {
                          if (!isActive) {
                            onSelectMeasure?.(mIdx);
                          }
                          onAddNote?.(mIdx, pitch);
                        }
                  }
                  onSelect={readOnly ? undefined : entryIdx => onSelectEntry?.(mIdx, entryIdx)}
                  onSelectChord={readOnly ? undefined : entryIdx => onSelectChord?.(mIdx, entryIdx)}
                  onPressMeasure={readOnly ? undefined : () => onSelectMeasure?.(mIdx)}
                />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetContainer: {
    gap: 10,
  },
  systemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: palette.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 6,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  systemCell: {
    minWidth: 0,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  systemCellActive: {
    borderColor: '#74a38f',
    backgroundColor: '#f6fbf8',
  },
  focusCard: {
    width: '100%',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: palette.paper,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.border,
  },
  activeHighlight: {
    borderColor: '#74a38f',
  },
  focusHeader: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  focusTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  measureLabel: {
    color: palette.accent,
    fontSize: 13,
    fontFamily: fonts.strong,
  },
  sectionChip: {
    backgroundColor: palette.gold,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  sectionChipText: {
    color: palette.ink,
    fontSize: 11,
    fontFamily: fonts.strong,
  },
  meta: {
    color: palette.muted,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  hint: {
    color: palette.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    marginTop: 4,
  },
});
