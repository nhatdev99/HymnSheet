import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  BarlineEnd,
  computeHairpinSpans,
  effectiveKeyAtMeasure,
  formatBeatCount,
  getCarriedTiePitch,
  getMeasureSlurSegments,
  getMelismaEndIndexInMeasure,
  measureLength,
  Pitch,
  samePitch,
  Score,
  shortKeyLabel,
} from '../score';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
  resolveMeasuresPerRow,
} from '../services/displaySettings';
import { LyricExtenderInfo, MeasureHairpinSegment, Staff } from '../Staff';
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

function computeMeasureDerivedProps(score: Score, mIdx: number) {
  const measure = score.measures[mIdx];
  const nextMeasure = score.measures[mIdx + 1];
  const isLastInScore = mIdx === score.measures.length - 1;
  const carriedTie = getCarriedTiePitch(score.measures, mIdx);

  // Check outgoing cross-bar tie
  const lastEntry = measure.entries[measure.entries.length - 1];
  const nextFirst = nextMeasure?.entries[0];
  const outgoingTieCrossBar = Boolean(
    lastEntry?.tieToNext &&
      lastEntry.pitch &&
      nextFirst?.pitch &&
      samePitch(lastEntry.pitch, nextFirst.pitch),
  );

  // Effective barlineEnd: if next measure changes key and this bar has default barline, show double barline '||'
  let barlineEnd: BarlineEnd | undefined = measure.barlineEnd;
  if (!barlineEnd && nextMeasure?.keyChange) {
    barlineEnd = 'double';
  } else if (!barlineEnd && isLastInScore) {
    barlineEnd = 'final';
  }

  const slurSegments = getMeasureSlurSegments(score.measures, mIdx);

  // Melisma lyric extender lines per entry
  const lyricExtenders: Record<number, LyricExtenderInfo> = {};
  for (let e = 0; e < measure.entries.length; e++) {
    const info = getMelismaEndIndexInMeasure(score.measures, mIdx, e);
    if (info.endEntryInMeasure !== null || info.continuesPastBar) {
      lyricExtenders[e] = info;
    }
  }

  return {
    effectiveKey: effectiveKeyAtMeasure(score, mIdx),
    carriedTie,
    outgoingTieCrossBar,
    barlineEnd,
    slurSegments,
    lyricExtenders,
  };
}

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

  const allHairpins = useMemo(() => computeHairpinSpans(score.measures), [score.measures]);

  function getHairpinsForMeasure(mIdx: number): MeasureHairpinSegment[] {
    const segs: MeasureHairpinSegment[] = [];
    for (const span of allHairpins) {
      if (mIdx < span.startMeasure || mIdx > span.endMeasure) continue;
      segs.push({
        kind: span.kind,
        startEntry: mIdx === span.startMeasure ? span.startEntry : null,
        endEntry: mIdx === span.endMeasure ? span.endEntry : null,
      });
    }
    return segs;
  }

  if (viewMode === 'focus' && !readOnly) {
    const measure = score.measures[activeMeasure];
    if (!measure) return null;
    const isPickup = Boolean(score.pickup && activeMeasure === 0);
    const displayNum = score.pickup ? activeMeasure : activeMeasure + 1;
    const derived = computeMeasureDerivedProps(score, activeMeasure);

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
            {measure.keyChange ? (
              <View style={styles.keyChip}>
                <Text style={styles.keyChipText}>
                  Đổi giọng → {shortKeyLabel(measure.keyChange)}
                </Text>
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
          keySignature={derived.effectiveKey}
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
          keyChangeLabel={measure.keyChange ? shortKeyLabel(measure.keyChange) : undefined}
          expressionText={measure.expression}
          barlineStart={measure.barlineStart}
          barlineEnd={derived.barlineEnd}
          ending={measure.ending}
          navigation={measure.navigation}
          carriedTiePitch={derived.carriedTie}
          outgoingTieCrossBar={derived.outgoingTieCrossBar}
          slurSegments={derived.slurSegments}
          hairpinSegments={getHairpinsForMeasure(activeMeasure)}
          lyricExtenders={derived.lyricExtenders}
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
            const derived = computeMeasureDerivedProps(score, mIdx);
            const hasMidKeyChange = Boolean(measure.keyChange && !isFirstInScore);

            // First measure in each line (or mid-song keyChange measure) gets extra flex weight for key signature
            const flexWeight = isFirstInRow
              ? dense ? 1.32 : 1.45
              : hasMidKeyChange
                ? 1.24
                : 1;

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
                  keySignature={derived.effectiveKey}
                  verseCount={score.verseCount}
                  selectedEntry={isActive ? selectedEntry : null}
                  activeVerse={activeVerse}
                  musicFont={musicFont}
                  showChords={showChords}
                  showLyrics={showLyrics}
                  showClef={isFirstInRow}
                  showKeySignature={isFirstInRow || hasMidKeyChange}
                  showMeter={isFirstInScore}
                  showVerseNumbers={isFirstInRow}
                  isLastMeasure={isLastInScore}
                  isPickup={isPickup}
                  sectionLabel={measure.section}
                  keyChangeLabel={hasMidKeyChange && measure.keyChange ? shortKeyLabel(measure.keyChange) : undefined}
                  expressionText={measure.expression}
                  measureNumber={displayNum}
                  barlineStart={measure.barlineStart}
                  barlineEnd={derived.barlineEnd}
                  ending={measure.ending}
                  navigation={measure.navigation}
                  carriedTiePitch={derived.carriedTie}
                  outgoingTieCrossBar={derived.outgoingTieCrossBar}
                  slurSegments={derived.slurSegments}
                  hairpinSegments={getHairpinsForMeasure(mIdx)}
                  lyricExtenders={derived.lyricExtenders}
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
    flexWrap: 'wrap',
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
  keyChip: {
    backgroundColor: palette.accentSoft,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  keyChipText: {
    color: palette.accent,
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
