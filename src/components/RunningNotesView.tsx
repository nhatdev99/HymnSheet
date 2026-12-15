import { Ionicons } from '@expo/vector-icons';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Pressable,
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
  expandMeasurePlayOrder,
  getCarriedTiePitch,
  getMeasureSlurSegments,
  getMelismaEndIndexInMeasure,
  layoutPositionsForWidth,
  MeasureMetrics,
  PlaybackCursor,
  PlaybackFrame,
  PlaybackLoopRange,
  samePitch,
  Score,
  scoreHasAnyChords,
  shortKeyLabel,
} from '../score';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
} from '../services/displaySettings';
import type { ActiveChordState, CountInState } from '../services/playbackController';
import { LyricExtenderInfo, MeasureHairpinSegment, Staff } from '../Staff';
import { fonts, SHEET_THEMES, SheetPalette } from '../theme';

export type RunningNotesHandle = {
  updateFrame: (frame: PlaybackFrame | null) => void;
};

type Props = {
  score: Score;
  isPlaying: boolean;
  playMelody: boolean;
  playChords: boolean;
  activeMeasure: number;
  playingPosition: PlaybackCursor | null;
  activeChord: ActiveChordState | null;
  countIn: CountInState | null;
  loopRange: PlaybackLoopRange | null;
  displaySettings?: DisplaySettings;
  sheetPalette?: SheetPalette;
  onSelectMeasure?: (measureIndex: number) => void;
  onQuickGenerateChords?: () => void;
};

type RibbonMeasureLayout = {
  stepIdx: number;
  measureIndex: number;
  offsetX: number;
  width: number;
  metrics: MeasureMetrics;
  entryXs: number[];
};

export const RunningNotesView = forwardRef<RunningNotesHandle, Props>(function RunningNotesView(
  {
    score,
    isPlaying,
    playMelody,
    playChords,
    activeMeasure,
    playingPosition,
    activeChord,
    countIn,
    loopRange,
    displaySettings = DEFAULT_DISPLAY_SETTINGS,
    sheetPalette = SHEET_THEMES.light,
    onSelectMeasure,
    onQuickGenerateChords,
  },
  ref,
) {
  const sp = sheetPalette;
  const { width: windowWidth } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState(0);
  const effWidth = viewportWidth > 0 ? viewportWidth : Math.max(320, windowWidth - 28);
  const playheadAnchorX = Math.round(effWidth * 0.28);

  const stepPx = effWidth >= 700 ? 6.6 : 5.8;
  const lyricFontSize = effWidth >= 700 ? 12.5 : 11.5;
  const chordFontSize = effWidth >= 700 ? 13.5 : 12.5;
  const { musicFont, showChords, showLyrics } = displaySettings;

  const hasChords = useMemo(() => scoreHasAnyChords(score), [score]);
  const allHairpins = useMemo(() => computeHairpinSpans(score.measures), [score.measures]);

  // Build ordered horizontal strip matching actual playback order (or active loop range)
  const playOrder = useMemo(() => {
    const n = score.measures.length;
    if (n === 0) return [];
    if (loopRange) {
      const lo = Math.max(0, Math.min(n - 1, Math.min(loopRange.startMeasure, loopRange.endMeasure)));
      const hi = Math.max(0, Math.min(n - 1, Math.max(loopRange.startMeasure, loopRange.endMeasure)));
      const arr: number[] = [];
      for (let m = lo; m <= hi; m++) arr.push(m);
      return arr;
    }
    return expandMeasurePlayOrder(score.measures);
  }, [score.measures, loopRange]);

  // Precompute deterministic horizontal offsetX and exact entry X coordinates for every measure in the ribbon
  const { ribbonItems, totalRibbonWidth } = useMemo(() => {
    const items: RibbonMeasureLayout[] = [];
    let cursorX = 0;

    for (let stepIdx = 0; stepIdx < playOrder.length; stepIdx++) {
      const mIdx = playOrder[stepIdx];
      const measure = score.measures[mIdx];
      if (!measure) continue;
      const isFirstInRibbon = stepIdx === 0;
      const hasMidKeyChange = Boolean(measure.keyChange && mIdx > 0);
      const metrics = computeMeasureMetrics(score, mIdx, {
        showClef: isFirstInRibbon,
        showKeySignature: isFirstInRibbon || hasMidKeyChange,
        showMeter: isFirstInRibbon,
        showChords,
        showLyrics,
        stepPx,
        lyricFontSize,
        chordFontSize,
        isLastInScore: mIdx === score.measures.length - 1,
      });

      const barWidth = Math.max(148, Math.round(metrics.minWidth + 24));
      const entryXs =
        metrics.minPositions.length === measure.entries.length
          ? layoutPositionsForWidth(metrics, barWidth)
          : [];

      items.push({
        stepIdx,
        measureIndex: mIdx,
        offsetX: cursorX,
        width: barWidth,
        metrics,
        entryXs,
      });
      cursorX += barWidth;
    }

    return { ribbonItems: items, totalRibbonWidth: cursorX };
  }, [score, playOrder, showChords, showLyrics, stepPx, lyricFontSize, chordFontSize]);

  const translateX = useRef(new Animated.Value(0)).current;
  const layoutRef = useRef({ ribbonItems, playheadAnchorX });
  layoutRef.current = { ribbonItems, playheadAnchorX };

  function computeWorldXForStep(
    items: RibbonMeasureLayout[],
    stepIdx: number,
    entryIndex: number,
    entryProgress: number,
  ): number {
    const item = items[stepIdx] ?? items[0];
    if (!item) return 0;

    if (entryIndex < 0 || item.entryXs.length === 0) {
      return item.offsetX + item.width * Math.max(0, Math.min(1, entryProgress));
    }

    const clampedEntry = Math.max(0, Math.min(item.entryXs.length - 1, entryIndex));
    const xStart = item.offsetX + item.entryXs[clampedEntry];

    let xEnd: number;
    if (clampedEntry + 1 < item.entryXs.length) {
      xEnd = item.offsetX + item.entryXs[clampedEntry + 1];
    } else {
      // Smoothly glide from the last note of this bar to the first note of the next bar (or barline end)
      const nextItem = items[stepIdx + 1];
      if (nextItem && nextItem.entryXs.length > 0) {
        xEnd = nextItem.offsetX + nextItem.entryXs[0];
      } else {
        xEnd = item.offsetX + item.width - 10;
      }
    }

    return xStart + (xEnd - xStart) * Math.max(0, Math.min(1, entryProgress));
  }

  // Imperative 60fps updater called directly from PlaybackController.onFrame (ZERO React re-renders!)
  useImperativeHandle(
    ref,
    () => ({
      updateFrame(frame: PlaybackFrame | null) {
        const { ribbonItems: items, playheadAnchorX: anchorX } = layoutRef.current;
        if (!frame || items.length === 0) return;
        const step =
          frame.playOrderStep >= 0 && frame.playOrderStep < items.length
            ? frame.playOrderStep
            : Math.max(
                0,
                items.findIndex(it => it.measureIndex === frame.measureIndex),
              );
        const worldX = computeWorldXForStep(items, step, frame.entryIndex, frame.entryProgress);
        translateX.setValue(anchorX - worldX);
      },
    }),
    [translateX],
  );

  // Align idle ribbon cleanly to the active measure's first note when not playing
  useEffect(() => {
    if (isPlaying || ribbonItems.length === 0) return;
    const step = Math.max(
      0,
      ribbonItems.findIndex(it => it.measureIndex === activeMeasure),
    );
    const worldX = computeWorldXForStep(ribbonItems, step, 0, 0);
    translateX.setValue(playheadAnchorX - worldX);
  }, [isPlaying, activeMeasure, ribbonItems, playheadAnchorX, translateX]);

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

  const currentMeasureNum = (playingPosition?.measureIndex ?? activeMeasure) + 1;
  const activeModeLabel =
    playMelody && playChords
      ? 'Giai điệu + Đệm đàn'
      : playChords
        ? 'Chỉ đệm đàn (hát theo)'
        : playMelody
          ? 'Chỉ giai điệu'
          : 'Chỉ chạy nốt';

  const currentChordSym = activeChord?.symbol ?? null;
  const nextChordSym = activeChord?.nextSymbol ?? null;

  return (
    <View
      testID="running-notes-view"
      style={[
        styles.wrapper,
        { backgroundColor: sp.rowBg, borderColor: sp.rowBorder },
      ]}
    >
      {/* Top Harmony Preview & Mode Strip */}
      <View style={[styles.headerStrip, { borderBottomColor: sp.rowBorder }]}>
        <View style={styles.chordPreviewRow}>
          <View style={[styles.chordNowBadge, { backgroundColor: sp.chord }]}>
            <Text style={[styles.chordNowLabel, { color: sp.rowBg }]}>Đệm</Text>
            <Text testID="running-current-chord" style={[styles.chordNowText, { color: sp.rowBg }]}>
              {currentChordSym ?? (hasChords ? '—' : 'Chưa có')}
            </Text>
          </View>

          {nextChordSym && (
            <View style={[styles.chordNextBadge, { backgroundColor: sp.keyBadgeBg }]}>
              <Ionicons name="arrow-forward" size={12} color={sp.muted} />
              <Text style={[styles.chordNextText, { color: sp.ink }]}>{nextChordSym}</Text>
            </View>
          )}

          {!hasChords && playChords && onQuickGenerateChords && (
            <Pressable
              testID="running-quick-chords-btn"
              accessibilityRole="button"
              onPress={onQuickGenerateChords}
              style={({ pressed }) => [
                styles.autoChordBtn,
                { backgroundColor: sp.keyBadgeBg, borderColor: sp.chord },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="sparkles-outline" size={13} color={sp.chord} />
              <Text style={[styles.autoChordBtnText, { color: sp.chord }]}>
                Tự tạo hợp âm đệm
              </Text>
            </Pressable>
          )}
        </View>

        <View style={styles.metaRight}>
          <Text style={[styles.modePillText, { color: sp.muted }]}>
            {activeModeLabel} · Ô {currentMeasureNum}/{score.measures.length}
          </Text>
        </View>
      </View>

      {/* Horizontal Continuous Scrolling Ribbon Stage */}
      <View
        style={styles.stageViewport}
        onLayout={e => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - viewportWidth) > 2) {
            setViewportWidth(w);
          }
        }}
      >
        {/* Subtle left fade zone behind already-sung notes */}
        <View
          pointerEvents="none"
          style={[
            styles.pastShade,
            {
              width: Math.max(0, playheadAnchorX),
              backgroundColor: sp.screenBg,
            },
          ]}
        />

        {/* Continuous horizontal Animated ribbon strip */}
        <Animated.View
          style={[
            styles.ribbonStrip,
            {
              width: Math.max(effWidth, totalRibbonWidth + effWidth),
              transform: [{ translateX }],
            },
          ]}
        >
          {ribbonItems.map(item => {
            const mIdx = item.measureIndex;
            const measure = score.measures[mIdx];
            const isFirstInRibbon = item.stepIdx === 0;
            const isLastInScore = mIdx === score.measures.length - 1;
            const isPickup = Boolean(score.pickup && mIdx === 0);
            const hasMidKeyChange = Boolean(measure.keyChange && mIdx > 0);
            const displayNum = score.pickup ? mIdx : mIdx + 1;
            const isPlayingMeasure = playingPosition?.measureIndex === mIdx;

            const nextMeasure = score.measures[mIdx + 1];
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
            if (!barlineEnd && nextMeasure?.keyChange) barlineEnd = 'double';
            else if (!barlineEnd && isLastInScore) barlineEnd = 'final';

            const slurSegments = getMeasureSlurSegments(score.measures, mIdx);
            const lyricExtenders: Record<number, LyricExtenderInfo> = {};
            for (let e = 0; e < measure.entries.length; e++) {
              const info = getMelismaEndIndexInMeasure(score.measures, mIdx, e);
              if (info.endEntryInMeasure !== null || info.continuesPastBar) {
                lyricExtenders[e] = info;
              }
            }

            return (
              <Pressable
                key={`${item.stepIdx}-${mIdx}`}
                onPress={() => onSelectMeasure?.(mIdx)}
                style={[styles.ribbonMeasureCell, { width: item.width }]}
              >
                <Staff
                  entries={measure.entries}
                  meter={score.meter}
                  keySignature={effectiveKeyAtMeasure(score, mIdx)}
                  verseCount={score.verseCount}
                  selectedEntry={null}
                  playingEntry={isPlayingMeasure ? playingPosition.entryIndex : null}
                  playingChordEntry={
                    activeChord && activeChord.measureIndex === mIdx
                      ? activeChord.entryIndex
                      : null
                  }
                  musicFont={musicFont}
                  stepPx={stepPx}
                  lyricFontSize={lyricFontSize}
                  chordFontSize={chordFontSize}
                  metrics={item.metrics}
                  showChords={showChords}
                  showLyrics={showLyrics}
                  showClef={isFirstInRibbon}
                  showKeySignature={isFirstInRibbon || hasMidKeyChange}
                  showMeter={isFirstInRibbon}
                  showVerseNumbers={isFirstInRibbon}
                  isLastMeasure={isLastInScore}
                  isPickup={isPickup}
                  sectionLabel={measure.section}
                  keyChangeLabel={
                    hasMidKeyChange && measure.keyChange
                      ? shortKeyLabel(measure.keyChange)
                      : undefined
                  }
                  expressionText={measure.expression}
                  measureNumber={displayNum}
                  barlineStart={measure.barlineStart}
                  barlineEnd={barlineEnd}
                  ending={measure.ending}
                  navigation={measure.navigation}
                  carriedTiePitch={carriedTie}
                  outgoingTieCrossBar={outgoingTieCrossBar}
                  slurSegments={slurSegments}
                  hairpinSegments={getHairpinsForMeasure(mIdx)}
                  lyricExtenders={lyricExtenders}
                  compact
                  sheetPalette={sp}
                  onPressMeasure={() => onSelectMeasure?.(mIdx)}
                />
              </Pressable>
            );
          })}
        </Animated.View>

        {/* Fixed Vertical Playhead Line at ~28% from left edge */}
        <View
          pointerEvents="none"
          style={[
            styles.fixedPlayhead,
            {
              left: playheadAnchorX - 1.5,
              backgroundColor: sp.chord,
            },
          ]}
        >
          <View style={[styles.playheadDiamond, { backgroundColor: sp.chord }]} />
        </View>

        {/* Count-In Overlay (1 · 2 · 3 · 4) */}
        {countIn && (
          <View
            testID="running-count-in-overlay"
            pointerEvents="none"
            style={[
              styles.countInOverlay,
              { backgroundColor: sp.chromeBg, borderColor: sp.chord },
            ]}
          >
            <Text style={[styles.countInLabel, { color: sp.chromeMuted }]}>Đếm nhịp vào</Text>
            <Text style={[styles.countInNumber, { color: sp.chord }]}>{countIn.beat}</Text>
            <View style={styles.countInDots}>
              {Array.from({ length: countIn.total }, (_, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.countInDot,
                    {
                      backgroundColor: idx + 1 <= countIn.beat ? sp.chord : sp.chromeBorder,
                    },
                  ]}
                />
              ))}
            </View>
          </View>
        )}
      </View>

      <Text style={[styles.footerHint, { color: sp.muted }]}>
        Nốt nhạc chạy mượt qua vạch dọc · Chạm ô nhịp bất kỳ để nhảy vị trí
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  chordPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  chordNowBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  chordNowLabel: {
    fontFamily: fonts.body,
    fontSize: 11,
    opacity: 0.85,
  },
  chordNowText: {
    fontFamily: fonts.strong,
    fontSize: 14,
  },
  chordNextBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chordNextText: {
    fontFamily: fonts.strong,
    fontSize: 13,
  },
  autoChordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  autoChordBtnText: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modePillText: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
  },
  stageViewport: {
    position: 'relative',
    width: '100%',
    overflow: 'hidden',
    paddingVertical: 10,
  },
  pastShade: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    opacity: 0.42,
    zIndex: 2,
  },
  ribbonStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  ribbonMeasureCell: {
    flexShrink: 0,
  },
  fixedPlayhead: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    width: 3,
    borderRadius: 2,
    zIndex: 5,
    opacity: 0.9,
  },
  playheadDiamond: {
    position: 'absolute',
    top: -3,
    left: -3.5,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  countInOverlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '22%',
    left: '36%',
    right: '36%',
    minWidth: 104,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 4,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 8,
  },
  countInLabel: {
    fontFamily: fonts.strong,
    fontSize: 11,
  },
  countInNumber: {
    fontFamily: fonts.strong,
    fontSize: 34,
    lineHeight: 38,
  },
  countInDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  countInDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  footerHint: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  pressed: {
    opacity: 0.72,
  },
});
