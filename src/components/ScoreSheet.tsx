import React, { useMemo, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  BarlineEnd,
  computeHairpinSpans,
  computeMeasureMetrics,
  effectiveKeyAtMeasure,
  formatBeatCount,
  getCarriedTiePitch,
  getMeasureSlurSegments,
  getMelismaEndIndexInMeasure,
  measureLength,
  packMeasuresIntoRows,
  Pitch,
  PlaybackCursor,
  PlaybackLoopRange,
  samePitch,
  Score,
  shortKeyLabel,
} from '../score';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
} from '../services/displaySettings';
import { LyricExtenderInfo, MeasureHairpinSegment, Staff } from '../Staff';
import { fonts, palette, SHEET_THEMES, SheetPalette } from '../theme';

export type SheetViewMode = 'system' | 'focus';

type Props = {
  score: Score;
  viewMode: SheetViewMode;
  activeMeasure: number;
  selectedEntry: number | null;
  playingPosition?: PlaybackCursor | null;
  playingChord?: { measureIndex: number | null; entryIndex: number | null } | null;
  playheadX?: Animated.Value;
  loopRange?: PlaybackLoopRange | null;
  activeVerse?: number;
  displaySettings?: DisplaySettings;
  sheetPalette?: SheetPalette;
  fitToWidth?: boolean;
  readOnly?: boolean;
  onSelectMeasure?: (measureIndex: number) => void;
  onSelectEntry?: (measureIndex: number, entryIndex: number) => void;
  onSelectChord?: (measureIndex: number, entryIndex: number) => void;
  onAddNote?: (measureIndex: number, pitch: Pitch) => void;
  onPressMeasureInReadOnly?: (measureIndex: number) => void;
  onMeasureRowLayout?: (measureIndices: number[], y: number, height: number) => void;
  onMeasurePositionsLayout?: (measureIndex: number, positions: number[], width: number) => void;
};

function computeMeasureDerivedProps(score: Score, mIdx: number) {
  const measure = score.measures[mIdx];
  const nextMeasure = score.measures[mIdx + 1];
  const isLastInScore = mIdx === score.measures.length - 1;
  const carriedTie = getCarriedTiePitch(score.measures, mIdx);

  const lastEntry = measure.entries[measure.entries.length - 1];
  const nextFirst = nextMeasure?.entries[0];
  const outgoingTieCrossBar = Boolean(
    lastEntry?.tieToNext &&
      lastEntry.pitch &&
      nextFirst?.pitch &&
      samePitch(lastEntry.pitch, nextFirst.pitch),
  );

  let barlineEnd: BarlineEnd | undefined = measure.barlineEnd;
  if (!barlineEnd && nextMeasure?.keyChange) {
    barlineEnd = 'double';
  } else if (!barlineEnd && isLastInScore) {
    barlineEnd = 'final';
  }

  const slurSegments = getMeasureSlurSegments(score.measures, mIdx);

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

export const ScoreSheet = React.memo(function ScoreSheet({
  score,
  viewMode,
  activeMeasure,
  selectedEntry,
  playingPosition = null,
  playingChord = null,
  playheadX,
  loopRange = null,
  activeVerse,
  displaySettings = DEFAULT_DISPLAY_SETTINGS,
  sheetPalette = SHEET_THEMES.light,
  fitToWidth,
  readOnly = false,
  onSelectMeasure,
  onSelectEntry,
  onSelectChord,
  onAddNote,
  onPressMeasureInReadOnly,
  onMeasureRowLayout,
  onMeasurePositionsLayout,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const effectiveWidth = containerWidth > 0 ? containerWidth : Math.max(320, windowWidth - 48);

  const { musicFont, showChords, showLyrics, staffScale } = displaySettings;
  const shouldFitToWidth = fitToWidth ?? displaySettings.fitToWidth ?? true;

  const allHairpins = useMemo(() => computeHairpinSpans(score.measures), [score.measures]);

  const packed = useMemo(
    () =>
      packMeasuresIntoRows(score, effectiveWidth, displaySettings.measuresPerRow, {
        scale: staffScale ?? 'normal',
        showChords,
        showLyrics,
        fitToWidth: shouldFitToWidth,
      }),
    [
      score,
      effectiveWidth,
      displaySettings.measuresPerRow,
      staffScale,
      showChords,
      showLyrics,
      shouldFitToWidth,
    ],
  );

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
    const focusStep = Math.max(5.5, packed.stepPx);
    const focusLyricSize = Math.max(11.5, packed.lyricFontSize);
    const focusChordSize = Math.max(12, packed.chordFontSize);
    const focusMetrics = computeMeasureMetrics(score, activeMeasure, {
      showClef: true,
      showKeySignature: true,
      showMeter: true,
      showChords,
      showLyrics,
      stepPx: focusStep,
      lyricFontSize: focusLyricSize,
      chordFontSize: focusChordSize,
      isLastInScore: activeMeasure === score.measures.length - 1,
    });
    const focusNeedsScroll = focusMetrics.minWidth > effectiveWidth - 24;

    const focusStaff = (
      <View style={focusNeedsScroll ? { width: focusMetrics.minWidth + 8 } : { width: '100%' }}>
        <Staff
          entries={measure.entries}
          meter={score.meter}
          keySignature={derived.effectiveKey}
          verseCount={score.verseCount}
          selectedEntry={selectedEntry}
          playingEntry={
            playingPosition && playingPosition.measureIndex === activeMeasure
              ? playingPosition.entryIndex
              : null
          }
          playingChordEntry={
            playingChord && playingChord.measureIndex === activeMeasure
              ? playingChord.entryIndex
              : null
          }
          playheadX={
            playingPosition && playingPosition.measureIndex === activeMeasure
              ? playheadX
              : undefined
          }
          activeVerse={activeVerse}
          musicFont={musicFont}
          stepPx={focusStep}
          lyricFontSize={focusLyricSize}
          chordFontSize={focusChordSize}
          metrics={focusMetrics}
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
          onPositionsLayout={
            onMeasurePositionsLayout
              ? (pos, w) => onMeasurePositionsLayout(activeMeasure, pos, w)
              : undefined
          }
        />
      </View>
    );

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

        {focusNeedsScroll ? (
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
            {focusStaff}
          </ScrollView>
        ) : (
          focusStaff
        )}

        {measure.entries.length === 0 && (
          <Text style={styles.hint}>
            Chạm trực tiếp lên khuông nhạc hoặc chọn nút cao độ để đặt nốt.
          </Text>
        )}
      </View>
    );
  }

  const dense = packed.stepPx <= 5.2;
  const rowWidth = packed.needsHorizontalScroll ? packed.contentWidth : undefined;
  const loopLo = loopRange ? Math.min(loopRange.startMeasure, loopRange.endMeasure) : -1;
  const loopHi = loopRange ? Math.max(loopRange.startMeasure, loopRange.endMeasure) : -1;

  const content = (
    <View style={[styles.sheetContainer, rowWidth ? { width: rowWidth } : undefined]}>
      {packed.rows.map((row, rowIdx) => (
        <View
          key={rowIdx}
          onLayout={
            onMeasureRowLayout
              ? e =>
                  onMeasureRowLayout(
                    row.measureIndices,
                    e.nativeEvent.layout.y,
                    e.nativeEvent.layout.height,
                  )
              : undefined
          }
          style={[
            styles.systemRow,
            { backgroundColor: sheetPalette.rowBg, borderColor: sheetPalette.rowBorder },
          ]}
        >
          {row.measureIndices.map((mIdx, colIdx) => {
            const measure = score.measures[mIdx];
            const mMetrics = row.metrics[colIdx];
            const isFirstInRow = colIdx === 0;
            const isFirstInScore = mIdx === 0;
            const isLastInScore = mIdx === score.measures.length - 1;
            const isPickup = Boolean(score.pickup && mIdx === 0);
            const isActive = !readOnly && mIdx === activeMeasure;
            const isPlayingMeasure = playingPosition?.measureIndex === mIdx;
            const isInLoop = loopRange !== null && mIdx >= loopLo && mIdx <= loopHi;
            const displayNum = score.pickup ? mIdx : mIdx + 1;
            const derived = computeMeasureDerivedProps(score, mIdx);
            const hasMidKeyChange = Boolean(measure.keyChange && !isFirstInScore);

            // Proportional elastic flex weight based on each measure's true note + lyric width!
            const flexWeight = Math.max(48, mMetrics.minWidth);
            const cellInteractive = !readOnly || Boolean(onPressMeasureInReadOnly);

            return (
              <Pressable
                key={mIdx}
                disabled={!cellInteractive}
                onPress={() => {
                  if (readOnly) {
                    onPressMeasureInReadOnly?.(mIdx);
                  } else {
                    onSelectMeasure?.(mIdx);
                  }
                }}
                style={[
                  styles.systemCell,
                  { flex: flexWeight },
                  isInLoop && styles.systemCellLoop,
                  isActive && styles.systemCellActive,
                  isPlayingMeasure && {
                    borderColor: sheetPalette.chord,
                  },
                ]}
              >
                <Staff
                  entries={measure.entries}
                  meter={score.meter}
                  keySignature={derived.effectiveKey}
                  verseCount={score.verseCount}
                  selectedEntry={isActive ? selectedEntry : null}
                  playingEntry={isPlayingMeasure ? playingPosition.entryIndex : null}
                  playingChordEntry={
                    playingChord && playingChord.measureIndex === mIdx
                      ? playingChord.entryIndex
                      : null
                  }
                  playheadX={isPlayingMeasure ? playheadX : undefined}
                  activeVerse={activeVerse}
                  musicFont={musicFont}
                  stepPx={packed.stepPx}
                  lyricFontSize={packed.lyricFontSize}
                  chordFontSize={packed.chordFontSize}
                  metrics={mMetrics}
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
                  sheetPalette={sheetPalette}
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
                  onPressMeasure={
                    readOnly
                      ? onPressMeasureInReadOnly
                        ? () => onPressMeasureInReadOnly(mIdx)
                        : undefined
                      : () => onSelectMeasure?.(mIdx)
                  }
                  onPositionsLayout={
                    onMeasurePositionsLayout
                      ? (pos, w) => onMeasurePositionsLayout(mIdx, pos, w)
                      : undefined
                  }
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
      {packed.needsHorizontalScroll ? (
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
});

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
  systemCellLoop: {
    borderColor: '#d9a441',
    backgroundColor: 'rgba(232, 185, 76, 0.10)',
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
