import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import {
  Articulation,
  BarlineEnd,
  BarlineStart,
  BreathMark,
  computeBeamGroups,
  computeDisplayedAccidentals,
  computeTupletBrackets,
  defaultAlterForStep,
  durationName,
  DURATIONS,
  DynamicLevel,
  Entry,
  entryTicks,
  estimateTextWidth,
  FLAT_TREBLE_STEPS,
  INPUT_HIGHEST_STEP,
  INPUT_LOWEST_STEP,
  KeySignature,
  layoutPositionsForWidth,
  MeasureMetrics,
  MeasureSlurSegment,
  Meter,
  meterParts,
  meterTicks,
  NavigationMark,
  Ornament,
  Pitch,
  pitchLabel,
  samePitch,
  SHARP_TREBLE_STEPS,
  VoltaEnding,
} from './score';
import { MusicFontId } from './services/displaySettings';
import { fonts, palette, SHEET_THEMES, SheetPalette } from './theme';

function accidentalGlyph(alter: -1 | 0 | 1): string {
  if (alter === 1) return '\uE262';
  if (alter === -1) return '\uE260';
  return '\uE261';
}

function articulationGlyph(art: Articulation): string {
  switch (art) {
    case 'staccato':
      return '\uE4A2';
    case 'accent':
      return '\uE4A0';
    case 'tenuto':
      return '\uE4A4';
    case 'marcato':
      return '\uE4AC';
  }
}

function ornamentGlyph(orn: Ornament): string {
  switch (orn) {
    case 'trill':
      return '\uE566';
    case 'mordent':
      return '\uE56C';
    case 'turn':
      return '\uE567';
  }
}

function breathGlyph(mark: BreathMark): string {
  return mark === 'caesura' ? '\uE4D1' : '\uE4CE';
}

function dynamicGlyph(dyn: DynamicLevel): string {
  switch (dyn) {
    case 'pp':
      return '\uE52B';
    case 'p':
      return '\uE520';
    case 'mp':
      return '\uE52C';
    case 'mf':
      return '\uE52D';
    case 'f':
      return '\uE522';
    case 'ff':
      return '\uE52F';
    case 'sfz':
      return '\uE539';
  }
}

function navigationDisplay(nav: NavigationMark): { isGlyph: boolean; text: string; alignLeft: boolean } {
  switch (nav) {
    case 'segno':
      return { isGlyph: true, text: '\uE047', alignLeft: true };
    case 'coda':
      return { isGlyph: true, text: '\uE048', alignLeft: true };
    case 'fine':
      return { isGlyph: false, text: 'Fine', alignLeft: false };
    case 'dc-al-fine':
      return { isGlyph: false, text: 'D.C. al Fine', alignLeft: false };
    case 'dc-al-coda':
      return { isGlyph: false, text: 'D.C. al Coda', alignLeft: false };
    case 'ds-al-fine':
      return { isGlyph: false, text: 'D.S. al Fine', alignLeft: false };
    case 'ds-al-coda':
      return { isGlyph: false, text: 'D.S. al Coda', alignLeft: false };
    case 'to-coda':
      return { isGlyph: false, text: 'To Coda', alignLeft: false };
  }
}

function timeSigGlyph(num: number): string {
  return String(num)
    .split('')
    .map(ch => String.fromCharCode(0xe080 + Number(ch)))
    .join('');
}

function ledgerStepsFor(step: number): number[] {
  const lines: number[] = [];
  if (step <= 0) {
    for (let s = 0; s >= step; s -= 2) lines.push(s);
  } else if (step >= 12) {
    for (let s = 12; s <= step; s += 2) lines.push(s);
  }
  return lines;
}

export type MeasureHairpinSegment = {
  kind: 'cresc' | 'dim';
  startEntry: number | null;
  endEntry: number | null;
};

export type LyricExtenderInfo = {
  endEntryInMeasure: number | null;
  continuesPastBar: boolean;
};

export type StaffProps = {
  entries: Entry[];
  meter: Meter;
  keySignature: KeySignature;
  verseCount: number;
  selectedEntry: number | null;
  playingEntry?: number | null;
  playingChordEntry?: number | null;
  playheadX?: Animated.Value;
  activeVerse?: number;
  musicFont?: MusicFontId;
  stepPx?: number;
  lyricFontSize?: number;
  chordFontSize?: number;
  metrics?: MeasureMetrics;
  showChords?: boolean;
  showLyrics?: boolean;
  showClef?: boolean;
  showKeySignature?: boolean;
  showMeter?: boolean;
  showVerseNumbers?: boolean;
  isLastMeasure?: boolean;
  isPickup?: boolean;
  sectionLabel?: string;
  keyChangeLabel?: string;
  expressionText?: string;
  measureNumber?: number;
  barlineStart?: BarlineStart;
  barlineEnd?: BarlineEnd;
  ending?: VoltaEnding;
  navigation?: NavigationMark;
  carriedTiePitch?: Pitch | null;
  outgoingTieCrossBar?: boolean;
  slurSegments?: MeasureSlurSegment[];
  hairpinSegments?: MeasureHairpinSegment[];
  lyricExtenders?: Record<number, LyricExtenderInfo>;
  compact?: boolean;
  dense?: boolean;
  sheetPalette?: SheetPalette;
  onAdd?: (pitch: Pitch) => void;
  onSelect?: (index: number) => void;
  onSelectChord?: (index: number) => void;
  onPressMeasure?: () => void;
  onPositionsLayout?: (positions: number[], width: number) => void;
};

export const Staff = memo(function Staff({
  entries,
  meter,
  keySignature,
  verseCount,
  selectedEntry,
  playingEntry = null,
  playingChordEntry = null,
  playheadX,
  activeVerse,
  musicFont = 'Bravura',
  stepPx = 6,
  lyricFontSize = 12,
  chordFontSize = 12.5,
  metrics,
  showChords = true,
  showLyrics = true,
  showClef = true,
  showKeySignature = true,
  showMeter = true,
  showVerseNumbers = true,
  isLastMeasure = false,
  isPickup = false,
  sectionLabel,
  keyChangeLabel,
  expressionText,
  measureNumber,
  barlineStart,
  barlineEnd,
  ending,
  navigation,
  carriedTiePitch = null,
  outgoingTieCrossBar = false,
  slurSegments = [],
  hairpinSegments = [],
  lyricExtenders,
  dense = false,
  sheetPalette = SHEET_THEMES.light,
  onAdd,
  onSelect,
  onSelectChord,
  onPressMeasure,
  onPositionsLayout,
}: StaffProps) {
  const sp = sheetPalette;
  const [width, setWidth] = useState(0);
  const pressY = useRef<number | undefined>(undefined);

  const scaleRatio = stepPx / 6.0;
  const isCompactStep = stepPx <= 4.2;
  const staffTop = Math.round(54 * Math.max(0.68, scaleRatio));
  const staffHeight = 8 * stepPx;
  const dynamicsY = staffTop + staffHeight + Math.round(16 * Math.max(0.66, scaleRatio));
  const lyricsTop = dynamicsY + Math.round(13 * Math.max(0.66, scaleRatio));
  const lyricRowHeight = Math.round(lyricFontSize + (isCompactStep ? 6 : 8.5));

  const pitchY = (step: number) => staffTop + (10 - step) * stepPx;

  const visibleVerses = showLyrics ? Math.max(1, Math.min(4, verseCount)) : 0;
  const totalHeight = showLyrics
    ? lyricsTop + visibleVerses * lyricRowHeight + 6
    : dynamicsY + 12;

  const fifths = keySignature.fifths;
  const keyAccCount = showKeySignature ? Math.abs(fifths) : 0;
  const hasLeftRepeat = barlineStart === 'repeat-start';
  const leftRepeatOffset = hasLeftRepeat ? Math.round(13 * scaleRatio) : 0;

  // SMuFL standard: 1 staff space (2 * stepPx) = 0.25 * fontSize => fontSize = 8 * stepPx
  const smuflStaffSize = Math.round(8 * stepPx);
  const accFontSize = Math.round(6.2 * stepPx);
  const keyAccFontSize = Math.round(5.8 * stepPx);
  const restFontSize = Math.round(7.4 * stepPx);
  const timeSigSize =
    musicFont === 'Petaluma'
      ? Math.round(5.1 * stepPx)
      : Math.round(7.4 * stepPx);

  const clefWidth = showClef ? Math.round((isCompactStep ? 24 : 27) * scaleRatio) : 0;
  const keyStart = leftRepeatOffset + (showClef ? clefWidth + 1.5 : 4);
  const keySpacing = Math.round((isCompactStep ? 7.4 : 8.2) * scaleRatio);
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + Math.round(3.5 * scaleRatio) : 0;
  const meterStart = keyStart + keyWidth;
  const meterWidth = showMeter ? Math.round((isCompactStep ? 17 : 20) * scaleRatio) : 0;

  const effectiveBarlineEnd: BarlineEnd =
    barlineEnd ?? (isLastMeasure ? 'final' : 'single');

  const displayedAccidentals = computeDisplayedAccidentals(entries, fifths, carriedTiePitch);
  const { top: meterTop, bottom: meterBottom } = meterParts(meter);

  const beamGroups = useMemo(() => computeBeamGroups(entries, meter), [entries, meter]);
  const tupletBrackets = useMemo(
    () => computeTupletBrackets(entries, beamGroups),
    [entries, beamGroups],
  );

  // Compute entry X positions using elastic lyrics-aware metrics when available,
  // falling back cleanly to proportional spacing in standalone focus mode.
  const positions = useMemo(() => {
    if (width <= 0 || entries.length === 0) return [];
    if (metrics && metrics.minPositions.length === entries.length) {
      return layoutPositionsForWidth(metrics, width);
    }
    const basePrefix =
      leftRepeatOffset +
      clefWidth +
      keyWidth +
      meterWidth +
      Math.round((showClef || showMeter || keyAccCount > 0 || hasLeftRepeat ? 10 : 12) * scaleRatio);
    const rightPad = Math.round(
      (effectiveBarlineEnd === 'repeat-both' ? 20 : effectiveBarlineEnd !== 'single' ? 16 : 12) *
        scaleRatio,
    );
    const noteArea = Math.max(20, width - basePrefix - rightPad);
    const totalCapacity = meterTicks(meter);
    const usedTicks = entries.reduce((sum, e) => sum + entryTicks(e), 0);
    const denom = isPickup && usedTicks > 0 ? Math.max(usedTicks, 4) : totalCapacity;
    const out: number[] = [];
    let elapsed = 0;
    for (let i = 0; i < entries.length; i++) {
      out.push(basePrefix + (noteArea * elapsed) / denom);
      elapsed += entryTicks(entries[i]);
    }
    return out;
  }, [
    width,
    entries,
    metrics,
    leftRepeatOffset,
    clefWidth,
    keyWidth,
    meterWidth,
    showClef,
    showMeter,
    keyAccCount,
    hasLeftRepeat,
    scaleRatio,
    effectiveBarlineEnd,
    meter,
    isPickup,
  ]);

  useEffect(() => {
    if (width > 0 && onPositionsLayout) {
      onPositionsLayout(positions, width);
    }
  }, [positions, width, onPositionsLayout]);

  // Exact vector notehead & stem proportions tied directly to stepPx (0.0px iOS/Android/Web error!)
  const rx = stepPx * 1.02;
  const ry = stepPx * 0.74;
  const stemHeight = Math.round(5.0 * stepPx);
  const stemStroke = Math.max(0.95, 1.38 * scaleRatio);

  // Map each beamed entry index to its computed stem geometry
  const beamedStemMap = useMemo(() => {
    const map = new Map<
      number,
      { stemUp: boolean; stemX: number; noteY: number; beamY: number }
    >();
    if (width <= 0 || positions.length === 0) return map;

    for (const group of beamGroups) {
      const firstIdx = group.indices[0];
      const lastIdx = group.indices[group.indices.length - 1];
      const firstX = positions[firstIdx];
      const lastX = positions[lastIdx];
      if (firstX === undefined || lastX === undefined) continue;
      const dx = Math.max(1, lastX - firstX);

      const firstPitch = entries[firstIdx].pitch!;
      const lastPitch = entries[lastIdx].pitch!;
      const firstNoteY = pitchY(firstPitch.step);
      const lastNoteY = pitchY(lastPitch.step);

      // Gentle engraved beam slope capped proportionally to staff size
      const maxDiff = Math.round(1.6 * stepPx);
      const clampedDiff = Math.max(-maxDiff, Math.min(maxDiff, (lastNoteY - firstNoteY) * 0.55));
      const slope = clampedDiff / dx;

      const minStem = Math.round(4.1 * stepPx);
      let startBeamY = group.stemUp ? firstNoteY - stemHeight : firstNoteY + stemHeight;

      for (const idx of group.indices) {
        const noteY = pitchY(entries[idx].pitch!.step);
        const targetYAtIdx = startBeamY + slope * (positions[idx] - firstX);
        if (group.stemUp) {
          const neededMax = noteY - minStem;
          if (targetYAtIdx > neededMax) {
            startBeamY -= targetYAtIdx - neededMax;
          }
        } else {
          const neededMin = noteY + minStem;
          if (targetYAtIdx < neededMin) {
            startBeamY += neededMin - targetYAtIdx;
          }
        }
      }

      for (const idx of group.indices) {
        const x = positions[idx];
        const stemX = group.stemUp ? x + rx - 0.6 : x - rx + 0.6;
        const noteY = pitchY(entries[idx].pitch!.step);
        const beamY = startBeamY + slope * (x - firstX);
        map.set(idx, { stemUp: group.stemUp, stemX, noteY, beamY });
      }
    }
    return map;
  }, [beamGroups, entries, positions, width, stemHeight, rx, stepPx]);

  const navDisplay = navigation ? navigationDisplay(navigation) : null;
  const barBot = staffTop + staffHeight;

  return (
    <View
      style={[styles.staff, { height: totalHeight }]}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {/* Top metadata row: measure number, section badge, key-change pill, expression */}
      {(measureNumber !== undefined || sectionLabel || keyChangeLabel || expressionText) && (
        <View pointerEvents="none" style={styles.topMetaRow}>
          {measureNumber !== undefined && (
            <Text style={[styles.measureNum, { color: sp.muted }]}>
              {isPickup ? 'Lấy đà' : String(measureNumber)}
            </Text>
          )}
          {sectionLabel ? (
            <View style={[styles.sectionBadge, { backgroundColor: sp.sectionBg }]}>
              <Text numberOfLines={1} style={[styles.sectionBadgeText, { color: sp.sectionText }]}>
                {sectionLabel}
              </Text>
            </View>
          ) : null}
          {keyChangeLabel ? (
            <View style={[styles.keyChangeBadge, { backgroundColor: sp.keyBadgeBg }]}>
              <Text numberOfLines={1} style={[styles.keyChangeText, { color: sp.keyBadgeText }]}>
                → {keyChangeLabel}
              </Text>
            </View>
          ) : null}
          {expressionText ? (
            <Text numberOfLines={1} style={[styles.expressionText, { color: sp.ink }]}>
              {expressionText}
            </Text>
          ) : null}
        </View>
      )}

      {/* Navigation mark (Segno / Coda / Fine / D.C. / D.S.) */}
      {navDisplay && !navDisplay.isGlyph && (
        <View
          pointerEvents="none"
          style={[styles.navBadge, navDisplay.alignLeft ? styles.navLeft : styles.navRight]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.navText,
              dense && styles.navTextDense,
              { color: sp.ink, backgroundColor: sp.navBg },
            ]}
          >
            {navDisplay.text}
          </Text>
        </View>
      )}

      {/* Volta ending bracket (1. / 2. / 1,2.) */}
      {ending && (
        <View pointerEvents="none" style={styles.voltaWrap}>
          <View style={[styles.voltaLeftHook, { backgroundColor: sp.ink }]} />
          <View style={[styles.voltaTopLine, { backgroundColor: sp.ink }]} />
          {ending === '1' && <View style={[styles.voltaRightHook, { backgroundColor: sp.ink }]} />}
          <Text style={[styles.voltaLabel, { color: sp.ink }]}>{ending}.</Text>
        </View>
      )}

      {/* UNIFIED VECTOR SVG ENGRAVING LAYER (0.0px coordinate drift on iOS, Android, and Web) */}
      {width > 0 && (
        <Svg
          pointerEvents="none"
          width={width}
          height={totalHeight}
          style={StyleSheet.absoluteFill}
        >
          {/* 1. Five horizontal staff lines */}
          {[0, 1, 2, 3, 4].map(line => {
            const ly = staffTop + 2 * stepPx * line;
            return (
              <Line
                key={`sl-${line}`}
                x1={0}
                y1={ly}
                x2={width}
                y2={ly}
                stroke={sp.staffLine}
                strokeWidth={1}
              />
            );
          })}

          {/* 2. Left repeat barline (|:) */}
          {hasLeftRepeat && (
            <G>
              <Rect x={0} y={staffTop} width={3} height={staffHeight} fill={sp.ink} />
              <Line x1={5.5} y1={staffTop} x2={5.5} y2={barBot} stroke={sp.staffLine} strokeWidth={1.1} />
              <Circle cx={10} cy={staffTop + 3 * stepPx} r={1.8} fill={sp.ink} />
              <Circle cx={10} cy={staffTop + 5 * stepPx} r={1.8} fill={sp.ink} />
            </G>
          )}

          {/* 3. Right barline */}
          {effectiveBarlineEnd === 'single' && (
            <Line x1={width - 0.6} y1={staffTop} x2={width - 0.6} y2={barBot} stroke={sp.staffLine} strokeWidth={1.1} />
          )}
          {effectiveBarlineEnd === 'double' && (
            <G>
              <Line x1={width - 4.5} y1={staffTop} x2={width - 4.5} y2={barBot} stroke={sp.staffLine} strokeWidth={1.1} />
              <Line x1={width - 0.6} y1={staffTop} x2={width - 0.6} y2={barBot} stroke={sp.staffLine} strokeWidth={1.1} />
            </G>
          )}
          {effectiveBarlineEnd === 'final' && (
            <G>
              <Line x1={width - 5.5} y1={staffTop} x2={width - 5.5} y2={barBot} stroke={sp.ink} strokeWidth={1.1} />
              <Rect x={width - 3} y={staffTop} width={3} height={staffHeight} fill={sp.ink} />
            </G>
          )}
          {effectiveBarlineEnd === 'repeat-end' && (
            <G>
              <Circle cx={width - 10.5} cy={staffTop + 3 * stepPx} r={1.8} fill={sp.ink} />
              <Circle cx={width - 10.5} cy={staffTop + 5 * stepPx} r={1.8} fill={sp.ink} />
              <Line x1={width - 5.5} y1={staffTop} x2={width - 5.5} y2={barBot} stroke={sp.ink} strokeWidth={1.1} />
              <Rect x={width - 3} y={staffTop} width={3} height={staffHeight} fill={sp.ink} />
            </G>
          )}
          {effectiveBarlineEnd === 'repeat-start' && (
            <G>
              <Rect x={width - 6} y={staffTop} width={3} height={staffHeight} fill={sp.ink} />
              <Line x1={width - 1} y1={staffTop} x2={width - 1} y2={barBot} stroke={sp.staffLine} strokeWidth={1.1} />
            </G>
          )}
          {effectiveBarlineEnd === 'repeat-both' && (
            <G>
              <Circle cx={width - 14} cy={staffTop + 3 * stepPx} r={1.8} fill={sp.ink} />
              <Circle cx={width - 14} cy={staffTop + 5 * stepPx} r={1.8} fill={sp.ink} />
              <Line x1={width - 9} y1={staffTop} x2={width - 9} y2={barBot} stroke={sp.ink} strokeWidth={1.1} />
              <Rect x={width - 6.5} y={staffTop} width={3} height={staffHeight} fill={sp.ink} />
              <Line x1={width - 1.5} y1={staffTop} x2={width - 1.5} y2={barBot} stroke={sp.ink} strokeWidth={1.1} />
            </G>
          )}

          {/* 4. Engraved SMuFL Clef, Key Signature, Time Signature, Segno/Coda using exact SVG baseline */}
          {showClef && (
            <SvgText
              x={leftRepeatOffset + 2}
              y={staffTop + 6 * stepPx}
              fontFamily={musicFont}
              fontSize={smuflStaffSize}
              fill={sp.ink}
            >
              {'\uE050'}
            </SvgText>
          )}

          {showKeySignature &&
            keyAccCount > 0 &&
            Array.from({ length: keyAccCount }, (_, idx) => {
              const step = fifths > 0 ? SHARP_TREBLE_STEPS[idx] : FLAT_TREBLE_STEPS[idx];
              return (
                <SvgText
                  key={`ks-${idx}`}
                  x={keyStart + idx * keySpacing}
                  y={pitchY(step)}
                  fontFamily={musicFont}
                  fontSize={keyAccFontSize}
                  fill={sp.ink}
                >
                  {fifths > 0 ? '\uE262' : '\uE260'}
                </SvgText>
              );
            })}

          {showMeter && (
            <G>
              <SvgText
                x={meterStart + meterWidth / 2}
                y={staffTop + 2 * stepPx}
                fontFamily={musicFont}
                fontSize={timeSigSize}
                fill={sp.ink}
                textAnchor="middle"
              >
                {timeSigGlyph(meterTop)}
              </SvgText>
              <SvgText
                x={meterStart + meterWidth / 2}
                y={staffTop + 6 * stepPx}
                fontFamily={musicFont}
                fontSize={timeSigSize}
                fill={sp.ink}
                textAnchor="middle"
              >
                {timeSigGlyph(meterBottom)}
              </SvgText>
            </G>
          )}

          {navDisplay && navDisplay.isGlyph && (
            <SvgText
              x={26}
              y={18}
              fontFamily={musicFont}
              fontSize={Math.round(4.4 * stepPx)}
              fill={sp.ink}
            >
              {navDisplay.text}
            </SvgText>
          )}

          {/* 5. Beamed stems + primary & secondary beam bars */}
          {beamGroups.map((group, gIdx) => {
            const firstInfo = beamedStemMap.get(group.indices[0]);
            const lastInfo = beamedStemMap.get(group.indices[group.indices.length - 1]);
            if (!firstInfo || !lastInfo) return null;
            const beamOffset = group.stemUp ? Math.max(4.4, 5.2 * scaleRatio) : -Math.max(4.4, 5.2 * scaleRatio);
            const dx = Math.max(1, lastInfo.stemX - firstInfo.stemX);
            const slope = (lastInfo.beamY - firstInfo.beamY) / dx;

            return (
              <G key={`beam-${gIdx}`}>
                {group.indices.map(idx => {
                  const info = beamedStemMap.get(idx);
                  if (!info) return null;
                  return (
                    <Line
                      key={`bstem-${idx}`}
                      x1={info.stemX}
                      y1={info.noteY}
                      x2={info.stemX}
                      y2={info.beamY}
                      stroke={sp.ink}
                      strokeWidth={stemStroke}
                    />
                  );
                })}
                <Line
                  x1={firstInfo.stemX - 0.5}
                  y1={firstInfo.beamY}
                  x2={lastInfo.stemX + 0.5}
                  y2={lastInfo.beamY}
                  stroke={sp.ink}
                  strokeWidth={Math.max(2.8, 3.4 * scaleRatio)}
                  strokeLinecap="butt"
                />
                {group.secondarySegments.map((seg, sIdx) => {
                  const fromInfo = beamedStemMap.get(seg.from);
                  const toInfo = beamedStemMap.get(seg.to);
                  if (!fromInfo || !toInfo) return null;
                  if (seg.stub) {
                    const stubLen = Math.max(6, Math.round(8.5 * scaleRatio));
                    const x1 = seg.stub === 'left' ? fromInfo.stemX - stubLen : fromInfo.stemX;
                    const x2 = seg.stub === 'left' ? fromInfo.stemX : fromInfo.stemX + stubLen;
                    const y1 = fromInfo.beamY + slope * (x1 - fromInfo.stemX) + beamOffset;
                    const y2 = fromInfo.beamY + slope * (x2 - fromInfo.stemX) + beamOffset;
                    return (
                      <Line
                        key={`sec-${gIdx}-${sIdx}`}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={sp.ink}
                        strokeWidth={Math.max(2.3, 2.8 * scaleRatio)}
                      />
                    );
                  }
                  return (
                    <Line
                      key={`sec-${gIdx}-${sIdx}`}
                      x1={fromInfo.stemX - 0.4}
                      y1={fromInfo.beamY + beamOffset}
                      x2={toInfo.stemX + 0.4}
                      y2={toInfo.beamY + beamOffset}
                      stroke={sp.ink}
                      strokeWidth={Math.max(2.3, 2.8 * scaleRatio)}
                    />
                  );
                })}
              </G>
            );
          })}

          {/* 6. Triplet brackets & italic '3' */}
          {tupletBrackets.map((tb, tIdx) => {
            const firstIdx = tb.indices[0];
            const lastIdx = tb.indices[tb.indices.length - 1];
            const x1 = positions[firstIdx] - 4;
            const x2 = positions[lastIdx] + 4;
            if (!Number.isFinite(x1) || !Number.isFinite(x2)) return null;
            const midX = (x1 + x2) / 2;

            if (tb.isBeamed) {
              const firstInfo = beamedStemMap.get(firstIdx);
              const lastInfo = beamedStemMap.get(lastIdx);
              const midBeamY =
                firstInfo && lastInfo
                  ? (firstInfo.beamY + lastInfo.beamY) / 2
                  : staffTop - 8;
              const textY = tb.stemUp ? midBeamY - 4 : midBeamY + 11;
              return (
                <SvgText
                  key={`tup-${tIdx}`}
                  x={midX}
                  y={textY}
                  fontSize={Math.max(9.5, Math.round(11 * scaleRatio))}
                  fontWeight="700"
                  fontStyle="italic"
                  fill={sp.ink}
                  textAnchor="middle"
                >
                  3
                </SvgText>
              );
            }

            let minY = staffTop - 7;
            for (const idx of tb.indices) {
              const p = entries[idx].pitch;
              if (p) {
                const ny = pitchY(p.step) - (p.step < 6 ? stemHeight + 7 : 12);
                if (ny < minY) minY = ny;
              }
            }
            const bracketY = Math.max(32, minY);
            const hookH = 4.5;
            return (
              <G key={`tup-b-${tIdx}`}>
                <Line x1={x1} y1={bracketY + hookH} x2={x1} y2={bracketY} stroke={sp.ink} strokeWidth={1.1} />
                <Line x1={x1} y1={bracketY} x2={Math.max(x1, midX - 6)} y2={bracketY} stroke={sp.ink} strokeWidth={1.1} />
                <Line x1={Math.min(x2, midX + 6)} y1={bracketY} x2={x2} y2={bracketY} stroke={sp.ink} strokeWidth={1.1} />
                <Line x1={x2} y1={bracketY} x2={x2} y2={bracketY + hookH} stroke={sp.ink} strokeWidth={1.1} />
                <SvgText
                  x={midX}
                  y={bracketY + 3.5}
                  fontSize={Math.max(9.5, Math.round(11 * scaleRatio))}
                  fontWeight="700"
                  fontStyle="italic"
                  fill={sp.ink}
                  textAnchor="middle"
                >
                  3
                </SvgText>
              </G>
            );
          })}

          {/* 7. Vector Noteheads, Ledger Lines, Accidentals, Dots, Unbeamed Stems/Flags, Rests & Articulations */}
          {entries.map((entry, idx) => {
            const x = positions[idx];
            if (x === undefined) return null;
            const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch.step);
            const beamed = beamedStemMap.get(idx);
            const stemUp = beamed
              ? beamed.stemUp
              : entry.pitch !== null && entry.pitch.step < 6;
            const displayedAcc = displayedAccidentals[idx];
            const ledgers = entry.pitch !== null ? ledgerStepsFor(entry.pitch.step) : [];
            const isLineNote = entry.pitch !== null && Math.abs(entry.pitch.step) % 2 === 0;
            const durationMeta = DURATIONS.find(item => item.ticks === entry.duration);

            const artY = stemUp ? y + Math.round(11 * scaleRatio) : y - Math.round(11 * scaleRatio);
            const fermataY = Math.min(y - Math.round(17 * scaleRatio), staffTop - 9);
            const ornamentY = Math.min(y - Math.round(15 * scaleRatio), staffTop - 8);

            const stemX = stemUp ? x + rx - 0.6 : x - rx + 0.6;
            const stemY2 = stemUp ? y - stemHeight : y + stemHeight;

            return (
              <G key={`ent-${idx}`}>
                {/* Selection highlight behind note */}
                {idx === selectedEntry && (
                  <Rect
                    x={x - rx - 5}
                    y={staffTop - 16}
                    width={(rx + 5) * 2}
                    height={staffHeight + 32}
                    rx={6}
                    fill={palette.accentSoft}
                    fillOpacity={0.85}
                  />
                )}

                {idx === playingEntry && (
                  <G>
                    <Rect
                      x={x - rx - 6}
                      y={staffTop - 18}
                      width={(rx + 6) * 2}
                      height={staffHeight + 36}
                      rx={7}
                      fill={sp.chord}
                      fillOpacity={0.22}
                    />
                    <Circle
                      cx={x}
                      cy={y}
                      r={rx + Math.max(4.5, 5.5 * scaleRatio)}
                      fill={sp.chord}
                      fillOpacity={0.24}
                      stroke={sp.chord}
                      strokeWidth={1.6}
                    />
                  </G>
                )}

                {entry.pitch === null ? (
                  <G>
                    <SvgText
                      x={x}
                      y={y}
                      fontFamily={musicFont}
                      fontSize={restFontSize}
                      fill={sp.ink}
                      textAnchor="middle"
                    >
                      {durationMeta?.rest ?? ''}
                    </SvgText>
                    {entry.dotted && (
                      <Circle
                        cx={x + Math.round(8.5 * scaleRatio)}
                        cy={y - stepPx * 0.45}
                        r={Math.max(1.8, 2.1 * scaleRatio)}
                        fill={sp.ink}
                      />
                    )}
                  </G>
                ) : (
                  <G>
                    {/* Ledger lines (pierce notehead dead-center) */}
                    {ledgers.map(ledgerStep => {
                      const ly = pitchY(ledgerStep);
                      return (
                        <Line
                          key={`lg-${idx}-${ledgerStep}`}
                          x1={x - rx - 3.5}
                          y1={ly}
                          x2={x + rx + 3.5}
                          y2={ly}
                          stroke={sp.ink}
                          strokeWidth={1.15}
                        />
                      );
                    })}

                    {/* Displayed accidental at exact SVG baseline y */}
                    {displayedAcc !== null && (
                      <SvgText
                        x={x - rx - Math.round(8.5 * scaleRatio)}
                        y={y}
                        fontFamily={musicFont}
                        fontSize={accFontSize}
                        fill={sp.ink}
                        textAnchor="middle"
                      >
                        {accidentalGlyph(displayedAcc)}
                      </SvgText>
                    )}

                    {/* Unbeamed Stem & Flag (drawn before hollow notehead so hollow center stays crisp) */}
                    {entry.duration < 16 && !beamed && (
                      <G>
                        <Line
                          x1={stemX}
                          y1={y}
                          x2={stemX}
                          y2={stemY2}
                          stroke={sp.ink}
                          strokeWidth={stemStroke}
                        />
                        {entry.duration <= 2 && (
                          <G>
                            {stemUp ? (
                              <>
                                <Path
                                  d={`M ${stemX} ${stemY2} C ${stemX + 7.5 * scaleRatio} ${stemY2 + 4 * scaleRatio} ${stemX + 8.5 * scaleRatio} ${stemY2 + 11 * scaleRatio} ${stemX + 3.8 * scaleRatio} ${stemY2 + 16 * scaleRatio}`}
                                  fill="none"
                                  stroke={sp.ink}
                                  strokeWidth={Math.max(1.7, 2.0 * scaleRatio)}
                                  strokeLinecap="round"
                                />
                                {entry.duration === 1 && (
                                  <Path
                                    d={`M ${stemX} ${stemY2 + 5.5 * scaleRatio} C ${stemX + 7.5 * scaleRatio} ${stemY2 + 9.5 * scaleRatio} ${stemX + 8.5 * scaleRatio} ${stemY2 + 16.5 * scaleRatio} ${stemX + 3.8 * scaleRatio} ${stemY2 + 21.5 * scaleRatio}`}
                                    fill="none"
                                    stroke={sp.ink}
                                    strokeWidth={Math.max(1.7, 2.0 * scaleRatio)}
                                    strokeLinecap="round"
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                <Path
                                  d={`M ${stemX} ${stemY2} C ${stemX + 7.5 * scaleRatio} ${stemY2 - 4 * scaleRatio} ${stemX + 8.5 * scaleRatio} ${stemY2 - 11 * scaleRatio} ${stemX + 3.8 * scaleRatio} ${stemY2 - 16 * scaleRatio}`}
                                  fill="none"
                                  stroke={sp.ink}
                                  strokeWidth={Math.max(1.7, 2.0 * scaleRatio)}
                                  strokeLinecap="round"
                                />
                                {entry.duration === 1 && (
                                  <Path
                                    d={`M ${stemX} ${stemY2 - 5.5 * scaleRatio} C ${stemX + 7.5 * scaleRatio} ${stemY2 - 9.5 * scaleRatio} ${stemX + 8.5 * scaleRatio} ${stemY2 - 16.5 * scaleRatio} ${stemX + 3.8 * scaleRatio} ${stemY2 - 21.5 * scaleRatio}`}
                                    fill="none"
                                    stroke={sp.ink}
                                    strokeWidth={Math.max(1.7, 2.0 * scaleRatio)}
                                    strokeLinecap="round"
                                  />
                                )}
                              </>
                            )}
                          </G>
                        )}
                      </G>
                    )}

                    {/* Exact Vector Engraved Notehead (0.0px offset across iOS/Android/Web) */}
                    {entry.duration === 16 ? (
                      <Ellipse
                        cx={x}
                        cy={y}
                        rx={rx * 1.18}
                        ry={ry * 1.02}
                        fill={sp.noteHollowFill}
                        stroke={sp.ink}
                        strokeWidth={Math.max(1.7, 2.0 * scaleRatio)}
                      />
                    ) : entry.duration === 8 ? (
                      <Ellipse
                        cx={x}
                        cy={y}
                        rx={rx}
                        ry={ry}
                        rotation={-18}
                        originX={x}
                        originY={y}
                        fill={sp.noteHollowFill}
                        stroke={sp.ink}
                        strokeWidth={Math.max(1.6, 1.85 * scaleRatio)}
                      />
                    ) : (
                      <Ellipse
                        cx={x}
                        cy={y}
                        rx={rx}
                        ry={ry}
                        rotation={-18}
                        originX={x}
                        originY={y}
                        fill={sp.ink}
                      />
                    )}

                    {/* Augmentation dot */}
                    {entry.dotted && (
                      <Circle
                        cx={x + rx + Math.max(3.2, 3.8 * scaleRatio)}
                        cy={isLineNote ? y - stepPx * 0.55 : y}
                        r={Math.max(1.8, 2.1 * scaleRatio)}
                        fill={sp.ink}
                      />
                    )}

                    {/* Articulation (staccato, accent, tenuto, marcato) */}
                    {entry.articulation && (
                      <SvgText
                        x={x}
                        y={artY}
                        fontFamily={musicFont}
                        fontSize={Math.round(5.0 * stepPx)}
                        fill={sp.ink}
                        textAnchor="middle"
                      >
                        {articulationGlyph(entry.articulation)}
                      </SvgText>
                    )}

                    {/* Ornament (trill, mordent, turn) */}
                    {entry.ornament && (
                      <SvgText
                        x={x}
                        y={entry.fermata ? ornamentY - 11 : ornamentY}
                        fontFamily={musicFont}
                        fontSize={Math.round(4.6 * stepPx)}
                        fill={sp.ink}
                        textAnchor="middle"
                      >
                        {ornamentGlyph(entry.ornament)}
                      </SvgText>
                    )}
                  </G>
                )}

                {/* Fermata above note or rest */}
                {entry.fermata && (
                  <SvgText
                    x={x}
                    y={fermataY}
                    fontFamily={musicFont}
                    fontSize={Math.round(5.2 * stepPx)}
                    fill={sp.ink}
                    textAnchor="middle"
                  >
                    {'\uE4C0'}
                  </SvgText>
                )}

                {/* Breath mark (,) or Caesura (//) */}
                {entry.breathAfter && (
                  <SvgText
                    x={x + rx + Math.round(6 * scaleRatio)}
                    y={staffTop - 2}
                    fontFamily={musicFont}
                    fontSize={Math.round(5.2 * stepPx)}
                    fill={sp.ink}
                  >
                    {breathGlyph(entry.breathAfter)}
                  </SvgText>
                )}

                {/* Dynamic marking below staff */}
                {entry.dynamic && (
                  <SvgText
                    x={x}
                    y={dynamicsY}
                    fontFamily={musicFont}
                    fontSize={Math.round(4.6 * stepPx)}
                    fill={sp.ink}
                    textAnchor="middle"
                  >
                    {dynamicGlyph(entry.dynamic)}
                  </SvgText>
                )}
              </G>
            );
          })}

          {/* 8. Incoming cross-bar tie half-arc (smooth proportional arch, clears treble clef) */}
          {carriedTiePitch && entries[0]?.pitch && positions[0] !== undefined && (() => {
            const xEnd = positions[0] - rx - 1.5;
            const minLeft = showClef || keyAccCount > 0 ? Math.max(1, meterStart + meterWidth - 2) : 1;
            const xStart = Math.max(minLeft, xEnd - Math.min(18, Math.max(8, xEnd - minLeft)));
            const span = xEnd - xStart;
            if (span < 4) return null;
            const noteY = pitchY(entries[0].pitch!.step);
            const stemInfo = beamedStemMap.get(0);
            const stemUp = stemInfo ? stemInfo.stemUp : entries[0].pitch!.step < 6;
            const baseY = stemUp ? noteY + ry + 2 : noteY - ry - 2;
            const arch = Math.min(7, Math.max(2.2, span * 0.26));
            const ctrlY = stemUp ? baseY + arch : baseY - arch;
            return (
              <Path
                d={`M ${xStart} ${baseY} Q ${(xStart + xEnd) / 2} ${ctrlY} ${xEnd} ${baseY}`}
                stroke={sp.ink}
                strokeWidth={1.65}
                strokeLinecap="round"
                fill="none"
              />
            );
          })()}

          {/* 9. Intra-measure & outgoing cross-bar ties (smooth Bezier) */}
          {entries.map((entry, idx) => {
            if (!entry.tieToNext || !entry.pitch || positions[idx] === undefined) return null;
            const isLast = idx === entries.length - 1;
            const connectsIntra = !isLast && samePitch(entry.pitch, entries[idx + 1]?.pitch);
            const connectsCross = isLast && outgoingTieCrossBar;
            if (!connectsIntra && !connectsCross && !isLast) return null;

            const x1 = positions[idx] + rx + 1.5;
            const x2 = connectsIntra ? positions[idx + 1] - rx - 1.5 : width - 1;
            const span = x2 - x1;
            if (span < 4) return null;

            const noteY = pitchY(entry.pitch.step);
            const stemInfo = beamedStemMap.get(idx);
            const stemUp = stemInfo ? stemInfo.stemUp : entry.pitch.step < 6;
            const baseY = stemUp ? noteY + ry + 2 : noteY - ry - 2;
            const arch = Math.min(9.5, Math.max(2.2, span * 0.24));
            const ctrlY = stemUp ? baseY + arch : baseY - arch;

            return (
              <Path
                key={`tie-${idx}`}
                d={`M ${x1} ${baseY} Q ${(x1 + x2) / 2} ${ctrlY} ${x2} ${baseY}`}
                stroke={sp.ink}
                strokeWidth={1.65}
                strokeLinecap="round"
                fill="none"
              />
            );
          })}

          {/* 10. Curved Bezier Slurs (intra-measure & cross-bar) */}
          {slurSegments.map((seg, sIdx) => {
            const x1 =
              seg.startEntry !== null && positions[seg.startEntry] !== undefined
                ? positions[seg.startEntry] + 1
                : 2;
            const x2 =
              seg.endEntry !== null && positions[seg.endEntry] !== undefined
                ? positions[seg.endEntry] - 1
                : width - 2;
            const span = x2 - x1;
            if (span <= 6) return null;

            const startEntryObj =
              seg.startEntry !== null ? entries[seg.startEntry] : entries[0];
            const endEntryObj =
              seg.endEntry !== null ? entries[seg.endEntry] : entries[entries.length - 1];
            const y1Base = startEntryObj?.pitch ? pitchY(startEntryObj.pitch.step) : staffTop + staffHeight / 2;
            const y2Base = endEntryObj?.pitch ? pitchY(endEntryObj.pitch.step) : staffTop + staffHeight / 2;

            const y1 = seg.above ? Math.min(y1Base - ry - 6, staffTop - 2) : Math.max(y1Base + ry + 6, barBot + 3);
            const y2 = seg.above ? Math.min(y2Base - ry - 6, staffTop - 2) : Math.max(y2Base + ry + 6, barBot + 3);
            const arch = Math.min(13, Math.max(5.5, span * 0.16));
            const midY = (y1 + y2) / 2 + (seg.above ? -arch : arch);

            return (
              <Path
                key={`slur-${sIdx}`}
                d={`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${midY} ${x2} ${y2}`}
                stroke={sp.ink}
                strokeWidth={1.75}
                strokeLinecap="round"
                fill="none"
              />
            );
          })}

          {/* 11. Hairpins (< crescendo / > diminuendo) continuous across barlines */}
          {hairpinSegments.map((hp, hIdx) => {
            const x1 =
              hp.startEntry !== null && positions[hp.startEntry] !== undefined
                ? positions[hp.startEntry] - 4
                : 2;
            const x2 =
              hp.endEntry !== null && positions[hp.endEntry] !== undefined
                ? positions[hp.endEntry] + 8
                : width - 2;
            if (x2 <= x1 + 8) return null;
            const cy = dynamicsY - 2;
            const fullSpread = 4.8;
            const midSpread = 2.4;
            const leftSpread =
              hp.kind === 'cresc'
                ? hp.startEntry === null ? midSpread : 0
                : hp.startEntry === null ? midSpread : fullSpread;
            const rightSpread =
              hp.kind === 'cresc'
                ? hp.endEntry === null ? midSpread : fullSpread
                : hp.endEntry === null ? midSpread : 0;
            return (
              <G key={`hp-${hIdx}`}>
                <Line x1={x1} y1={cy - leftSpread} x2={x2} y2={cy - rightSpread} stroke={sp.ink} strokeWidth={1.25} />
                <Line x1={x1} y1={cy + leftSpread} x2={x2} y2={cy + rightSpread} stroke={sp.ink} strokeWidth={1.25} />
              </G>
            );
          })}

          {/* 12. Melisma lyric extender lines (___) under slurred & tied continuation notes */}
          {showLyrics &&
            lyricExtenders &&
            entries.map((entry, idx) => {
              const ext = lyricExtenders[idx];
              if (!ext || !entry.lyrics || entry.lyrics.length === 0 || positions[idx] === undefined) {
                return null;
              }
              const endX = ext.continuesPastBar
                ? width - 3
                : ext.endEntryInMeasure !== null && positions[ext.endEntryInMeasure] !== undefined
                  ? positions[ext.endEntryInMeasure] + 5
                  : positions[idx];

              return Array.from({ length: visibleVerses }, (_, vIdx) => {
                const syl = entry.lyrics?.[vIdx]?.trim();
                if (!syl || syl.endsWith('-')) return null;
                const wordW = estimateTextWidth(syl, lyricFontSize, false);
                const startX = positions[idx] + wordW / 2 + 2;
                if (endX <= startX + 4) return null;
                const lineY = lyricsTop + vIdx * lyricRowHeight + Math.round(lyricFontSize + 1.5);
                return (
                  <Line
                    key={`ext-${idx}-${vIdx}`}
                    x1={startX}
                    y1={lineY}
                    x2={endX}
                    y2={lineY}
                    stroke={sp.ink}
                    strokeWidth={1.05}
                    strokeOpacity={0.75}
                  />
                );
              });
            })}
        </Svg>
      )}

      {/* Verse numbers along left edge */}
      {showLyrics && showVerseNumbers && visibleVerses > 1 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: visibleVerses }, (_, vIdx) => (
            <Text
              key={vIdx}
              style={[
                styles.verseIndex,
                { color: activeVerse === vIdx ? sp.chord : sp.muted },
                { top: lyricsTop + vIdx * lyricRowHeight },
              ]}
            >
              {vIdx + 1}.
            </Text>
          ))}
        </View>
      )}

      {/* Background press area to select measure or tap-to-add note */}
      {(onAdd || onPressMeasure) && (
        <Pressable
          accessible={false}
          testID="staff-entry-area"
          style={[
            styles.tapArea,
            { top: Math.max(0, staffTop - 20), height: (showLyrics ? lyricsTop : totalHeight) - Math.max(0, staffTop - 20) },
          ]}
          onPressIn={event => {
            pressY.current = event.nativeEvent.locationY;
          }}
          onPress={event => {
            if (!onAdd) {
              onPressMeasure?.();
              return;
            }
            const localY = event.nativeEvent.locationY ?? pressY.current;
            pressY.current = undefined;
            if (localY === undefined || !Number.isFinite(localY)) return;
            const absoluteY = localY + Math.max(0, staffTop - 20);
            const rawStep = Math.round(10 - (absoluteY - staffTop) / stepPx);
            const step = Math.min(INPUT_HIGHEST_STEP, Math.max(INPUT_LOWEST_STEP, rawStep));
            const alter = defaultAlterForStep(step, fifths);
            onAdd({ step, alter });
          }}
        />
      )}

      {/* Interactive hit overlays for chords, notes, and full non-truncated Vietnamese lyrics */}
      {width > 0 &&
        entries.map((entry, index) => {
          const x = positions[index];
          if (x === undefined) return null;
          const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch.step);
          const active = index === selectedEntry;
          const isPlayingNote = index === playingEntry;
          const isPlayingChord = index === playingChordEntry;

          const chordW =
            showChords && entry.chord ? estimateTextWidth(entry.chord, chordFontSize, true) + 6 : 0;
          const chordLeft = Math.max(2, Math.min(width - chordW - 2, x - chordW / 2));

          return (
            <View key={index} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {/* Chord symbol above the staff */}
              {showChords && entry.chord ? (
                <Pressable
                  accessibilityRole={onSelectChord || onSelect ? 'button' : undefined}
                  accessibilityLabel={`Hợp âm ${entry.chord}`}
                  disabled={!onSelectChord && !onSelect}
                  onPress={() => (onSelectChord ?? onSelect)?.(index)}
                  style={[
                    styles.chordPill,
                    {
                      left: chordLeft,
                      top: Math.max(11, staffTop - Math.round(31 * Math.max(0.68, scaleRatio))),
                    },
                    active && { backgroundColor: sp.accentSoft },
                    isPlayingChord && { backgroundColor: sp.chord, paddingHorizontal: 4, borderRadius: 5 },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.chordText,
                      {
                        color: isPlayingChord ? sp.rowBg : sp.chord,
                        fontSize: chordFontSize,
                        lineHeight: Math.round(chordFontSize + 3.5),
                      },
                    ]}
                  >
                    {entry.chord}
                  </Text>
                </Pressable>
              ) : null}

              {/* Note / rest touch target */}
              {onSelect && (
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.pitch === null ? 'Dấu lặng' : pitchLabel(entry.pitch)} ${durationName(entry.duration, entry.dotted, entry.tuplet)}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => onSelect(index)}
                  style={[
                    styles.hitTarget,
                    {
                      left: x - Math.max(10, rx + 5),
                      top: Math.max(0, y - 24),
                      width: Math.max(20, (rx + 5) * 2),
                      height: 48,
                    },
                  ]}
                />
              )}

              {/* Lyrics rows below the staff — sized to full syllable width with ZERO ellipsis clipping */}
              {showLyrics &&
                entry.pitch !== null &&
                entry.lyrics &&
                entry.lyrics.length > 0 &&
                Array.from({ length: visibleVerses }, (_, vIdx) => {
                  const syllable = entry.lyrics?.[vIdx]?.trim();
                  if (!syllable) return null;
                  const neededW = estimateTextWidth(syllable, lyricFontSize, false) + 3;
                  const boxWidth = Math.min(width - 2, Math.max(16, neededW));
                  const boxLeft = Math.max(1, Math.min(width - boxWidth - 1, x - boxWidth / 2));
                  return (
                    <Pressable
                      key={vIdx}
                      disabled={!onSelect}
                      onPress={() => onSelect?.(index)}
                      style={[
                        styles.lyricCell,
                        {
                          left: boxLeft,
                          top: lyricsTop + vIdx * lyricRowHeight,
                          width: boxWidth,
                        },
                        active && activeVerse === vIdx && { backgroundColor: sp.accentSoft },
                        isPlayingNote && {
                          backgroundColor: sp.accentSoft,
                          borderRadius: 4,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.lyricText,
                          {
                            color: isPlayingNote || active ? sp.chord : sp.ink,
                            fontSize: lyricFontSize,
                            lineHeight: Math.round(lyricFontSize + 4.5),
                            letterSpacing: lyricFontSize <= 10 ? -0.2 : 0,
                          },
                          (isPlayingNote || active) && styles.lyricTextActive,
                        ]}
                      >
                        {syllable}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          );
        })}

      {/* Smooth 60fps continuous vertical playhead bar */}
      {width > 0 && playheadX && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.playheadNeedle,
            {
              top: Math.max(6, staffTop - 22),
              height: staffHeight + 44,
              backgroundColor: sp.chord,
              transform: [{ translateX: playheadX }],
            },
          ]}
        />
      )}
    </View>
  );
});

const { ink, accent, accentSoft, muted, gold } = palette;

const styles = StyleSheet.create({
  staff: {
    position: 'relative',
    width: '100%',
  },
  topMetaRow: {
    position: 'absolute',
    left: 4,
    top: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    zIndex: 3,
  },
  measureNum: {
    fontSize: 10,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 14,
  },
  sectionBadge: {
    backgroundColor: gold,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    maxWidth: 88,
  },
  sectionBadgeText: {
    fontSize: 10,
    fontFamily: fonts.strong,
    color: ink,
    lineHeight: 13,
  },
  keyChangeBadge: {
    backgroundColor: accentSoft,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  keyChangeText: {
    fontSize: 9.5,
    fontFamily: fonts.strong,
    color: accent,
    lineHeight: 13,
  },
  expressionText: {
    fontSize: 10,
    fontFamily: fonts.body,
    fontStyle: 'italic',
    color: ink,
    lineHeight: 13,
    maxWidth: 80,
  },
  navBadge: {
    position: 'absolute',
    top: 1,
    zIndex: 4,
  },
  navLeft: {
    left: 24,
  },
  navRight: {
    right: 4,
  },
  navText: {
    fontSize: 10.5,
    fontFamily: fonts.strong,
    fontStyle: 'italic',
    color: ink,
    backgroundColor: '#f6f2e7',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  navTextDense: {
    fontSize: 9.5,
  },
  voltaWrap: {
    position: 'absolute',
    left: 2,
    right: 2,
    top: 13,
    height: 11,
    zIndex: 2,
  },
  voltaTopLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1.3,
    backgroundColor: ink,
  },
  voltaLeftHook: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1.3,
    height: 10,
    backgroundColor: ink,
  },
  voltaRightHook: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 1.3,
    height: 10,
    backgroundColor: ink,
  },
  voltaLabel: {
    position: 'absolute',
    left: 4,
    top: 1,
    fontSize: 9.5,
    fontFamily: fonts.strong,
    color: ink,
    lineHeight: 11,
  },
  tapArea: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  chordPill: {
    position: 'absolute',
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 5,
    zIndex: 5,
  },
  chordPillActive: {
    backgroundColor: accentSoft,
  },
  chordText: {
    color: accent,
    fontFamily: fonts.strong,
  },
  hitTarget: {
    position: 'absolute',
    zIndex: 4,
  },
  verseIndex: {
    position: 'absolute',
    left: 4,
    fontSize: 10,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 16,
  },
  verseIndexActive: {
    color: accent,
  },
  lyricCell: {
    position: 'absolute',
    alignItems: 'center',
    borderRadius: 4,
    zIndex: 3,
  },
  lyricCellActive: {
    backgroundColor: accentSoft,
  },
  lyricText: {
    fontFamily: fonts.body,
    color: ink,
    textAlign: 'center',
  },
  lyricTextActive: {
    color: accent,
    fontFamily: fonts.strong,
  },
  playheadNeedle: {
    position: 'absolute',
    left: 0,
    width: 2.5,
    borderRadius: 2,
    opacity: 0.78,
    zIndex: 6,
  },
});
