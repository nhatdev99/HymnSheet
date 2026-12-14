import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  formatBeatCount,
  getCarriedTiePitch,
  measureLength,
  Pitch,
  Score,
} from '../score';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
  resolveMeasuresPerRow,
} from '../services/displaySettings';
import { Staff } from '../Staff';
import { fonts, palette } from '../theme';

export type SheetViewMode = 'system' | 'focus';

type Props = {
  score: Score;
  viewMode: SheetViewMode;
  activeMeasure: number;
  selectedEntry: number | null;
  activeVerse?: number;
  displaySettings?: DisplaySettings;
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
  displaySettings = DEFAULT_DISPLAY_SETTINGS,
  readOnly = false,
  onSelectMeasure,
  onSelectEntry,
  onSelectChord,
  onAddNote,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const effectiveWidth = containerWidth > 0 ? containerWidth : Math.max(320, windowWidth - 48);

  const measuresPerRow = resolveMeasuresPerRow(displaySettings.measuresPerRow, effectiveWidth);
  const { musicFont, showChords, showLyrics } = displaySettings;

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
          musicFont={musicFont}
          showChords={showChords}
          showLyrics={showLyrics}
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

  // Group measures into multi-measure staff lines (2..6 measures per row)
  const rows: number[][] = [];
  for (let i = 0; i < score.measures.length; i += measuresPerRow) {
    const row: number[] = [];
    for (let j = i; j < Math.min(score.measures.length, i + measuresPerRow); j++) {
      row.push(j);
    }
    rows.push(row);
  }

  const avgWidth = effectiveWidth / Math.max(1, measuresPerRow);
  const dense = avgWidth < 155;
  // Minimum comfortable total width per row so 3 bars fit directly on iPhone (314px <= ~350px)
  // while 4, 5, 6 bars on small phones smoothly enable horizontal scrolling without overlapping notes.
  const firstMin = dense ? 118 : 148;
  const otherMin = dense ? 92 : 116;
  const minRowWidth = firstMin + Math.max(0, measuresPerRow - 1) * otherMin;
  const needsHorizontalScroll = minRowWidth > effectiveWidth + 2;
  const rowWidth = needsHorizontalScroll ? minRowWidth : undefined;

  const content = (
    <View style={[styles.sheetContainer, rowWidth ? { width: rowWidth } : undefined]}>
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

            // First measure in each line gets slightly wider flex weight for clef + key + meter
            const flexWeight = isFirstInRow ? (dense ? 1.32 : 1.45) : 1;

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
                  musicFont={musicFont}
                  showChords={showChords}
                  showLyrics={showLyrics}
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
                  dense={dense}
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

  return (
    <View
      style={styles.measureContainer}
      onLayout={e => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - containerWidth) > 2) {
          setContainerWidth(w);
        }
      }}
    >
      {needsHorizontalScroll ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          contentContainerStyle={styles.horizontalScrollContent}
        >
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  measureContainer: {
    width: '100%',
  },
  horizontalScrollContent: {
    paddingBottom: 4,
  },
  sheetContainer: {
    gap: 10,
    width: '100%',
  },
  systemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: palette.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 5,
    paddingVertical: 4,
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
    color: palette.ink,
    fontFamily: fonts.strong,
    fontSize: 13,
  },
  sectionChip: {
    backgroundColor: palette.gold,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  sectionChipText: {
    color: palette.ink,
    fontFamily: fonts.strong,
    fontSize: 11,
  },
  meta: {
    color: palette.muted,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  hint: {
    color: palette.muted,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
});
