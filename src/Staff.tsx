import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path, Text as SvgText } from 'react-native-svg';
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
  FLAT_TREBLE_STEPS,
  INPUT_HIGHEST_STEP,
  INPUT_LOWEST_STEP,
  KeySignature,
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
import { musicFontAscentRatio, MusicFontId } from './services/displaySettings';
import { fonts, palette } from './theme';

const STAFF_TOP = 64;
const STEP = 6;
const LYRICS_TOP = 152;
const LYRIC_ROW_HEIGHT = 22;

const pitchY = (step: number) => STAFF_TOP + (10 - step) * STEP;

function accidentalGlyph(alter: -1 | 0 | 1): string {
  if (alter === 1) return '\uE262';
  if (alter === -1) return '\uE260';
  return '\uE261';
}

function noteheadGlyph(duration: Entry['duration']): string {
  if (duration === 16) return '\uE0A2';
  if (duration === 8) return '\uE0A3';
  return '\uE0A4';
}

function flagGlyph(duration: Entry['duration'], stemUp: boolean): string | null {
  if (duration === 2) return stemUp ? '\uE240' : '\uE241';
  if (duration === 1) return stemUp ? '\uE242' : '\uE243';
  return null;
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

/**
 * Computes exact unclipped vertical text box positioning for any SMuFL font
 * (Bravura, Leland, Petaluma) so its musical baseline sits precisely at `baselineY`.
 */
function smuflBox(font: MusicFontId, fontSize: number, baselineY: number) {
  const half = Math.ceil(fontSize * musicFontAscentRatio(font)) + 1;
  return {
    fontFamily: font,
    fontSize,
    lineHeight: half * 2,
    top: baselineY - half,
    includeFontPadding: false as const,
  };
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
  activeVerse?: number;
  musicFont?: MusicFontId;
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
  onAdd?: (pitch: Pitch) => void;
  onSelect?: (index: number) => void;
  onSelectChord?: (index: number) => void;
  onPressMeasure?: () => void;
};

export function Staff({
  entries,
  meter,
  keySignature,
  verseCount,
  selectedEntry,
  activeVerse,
  musicFont = 'Bravura',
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
  compact = false,
  dense = false,
  onAdd,
  onSelect,
  onSelectChord,
  onPressMeasure,
}: StaffProps) {
  const [width, setWidth] = useState(0);
  const pressY = useRef<number | undefined>(undefined);

  const visibleVerses = showLyrics ? Math.max(1, Math.min(4, verseCount)) : 0;
  const totalHeight = showLyrics
    ? LYRICS_TOP + visibleVerses * LYRIC_ROW_HEIGHT + 8
    : STAFF_TOP + 82;

  const fifths = keySignature.fifths;
  const keyAccCount = showKeySignature ? Math.abs(fifths) : 0;
  const hasLeftRepeat = barlineStart === 'repeat-start';
  const leftRepeatOffset = hasLeftRepeat ? (dense ? 12 : 14) : 0;

  const clefSize = dense ? 40 : 44;
  const clefWidth = showClef ? (dense ? 26 : 32) : 3;
  const keyStart = leftRepeatOffset + clefWidth + (dense ? 1 : 2);
  const keySpacing = dense ? 6.5 : compact ? 8 : 10;
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + (dense ? 3 : 6) : 0;
  const meterStart = keyStart + keyWidth;
  const meterWidth = showMeter ? (dense ? 18 : 24) : 0;
  const firstNoteX =
    showClef || showMeter || keyAccCount > 0 || hasLeftRepeat
      ? Math.max(dense ? 14 : 22, meterStart + meterWidth + (dense ? 6 : 10))
      : dense
        ? 12
        : 20;

  const effectiveBarlineEnd: BarlineEnd =
    barlineEnd ?? (isLastMeasure ? 'final' : 'single');
  const rightPadding =
    effectiveBarlineEnd === 'repeat-both'
      ? dense ? 18 : 22
      : effectiveBarlineEnd === 'repeat-end' ||
          effectiveBarlineEnd === 'repeat-start' ||
          effectiveBarlineEnd === 'final' ||
          effectiveBarlineEnd === 'double'
        ? dense ? 14 : 18
        : dense ? 8 : 14;
  const noteArea = Math.max(20, width - firstNoteX - rightPadding);

  const totalCapacity = meterTicks(meter);
  const usedTicks = entries.reduce((sum, entry) => sum + entryTicks(entry), 0);
  const effectiveDenominator = isPickup && usedTicks > 0 ? Math.max(usedTicks, 4) : totalCapacity;

  const displayedAccidentals = computeDisplayedAccidentals(entries, fifths, carriedTiePitch);
  const { top: meterTop, bottom: meterBottom } = meterParts(meter);

  const beamGroups = useMemo(() => computeBeamGroups(entries, meter), [entries, meter]);
  const tupletBrackets = useMemo(
    () => computeTupletBrackets(entries, beamGroups),
    [entries, beamGroups],
  );

  // Precompute entry X positions so beams, slurs, ties, hairpins, and lyrics align accurately
  const positions: number[] = [];
  let elapsed = 0;
  for (let i = 0; i < entries.length; i++) {
    positions.push(firstNoteX + (noteArea * elapsed) / effectiveDenominator);
    elapsed += entryTicks(entries[i]);
  }

  const noteFontSize = dense ? 38 : 44;
  const restFontSize = dense ? 36 : 40;
  const accFontSize = dense ? 24 : 28;
  const keyAccFontSize = dense ? 24 : 28;
  const timeSigSize =
    musicFont === 'Petaluma' ? (dense ? 24 : 28) : dense ? 34 : 40;
  const stemHeight = dense ? 26 : 30;
  const headWidth = dense ? 10.5 : 12;

  // Map each beamed entry index to its computed stem geometry
  const beamedStemMap = useMemo(() => {
    const map = new Map<
      number,
      { stemUp: boolean; stemX: number; noteY: number; beamY: number }
    >();
    if (width <= 0) return map;

    for (const group of beamGroups) {
      const firstIdx = group.indices[0];
      const lastIdx = group.indices[group.indices.length - 1];
      const firstX = positions[firstIdx];
      const lastX = positions[lastIdx];
      const dx = Math.max(1, lastX - firstX);

      const firstPitch = entries[firstIdx].pitch!;
      const lastPitch = entries[lastIdx].pitch!;
      const firstNoteY = pitchY(firstPitch.step);
      const lastNoteY = pitchY(lastPitch.step);

      // Gentle engraved beam slope capped at +-10px
      const rawDiff = lastNoteY - firstNoteY;
      const clampedDiff = Math.max(-10, Math.min(10, rawDiff * 0.55));
      const slope = clampedDiff / dx;

      // Choose anchor offset so every note in the group has at least minStemLength
      const minStem = dense ? 22 : 25;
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
        const stemX = group.stemUp ? x + headWidth / 2 - 1 : x - headWidth / 2 + 1;
        const noteY = pitchY(entries[idx].pitch!.step);
        const beamY = startBeamY + slope * (x - firstX);
        map.set(idx, { stemUp: group.stemUp, stemX, noteY, beamY });
      }
    }
    return map;
  }, [beamGroups, entries, positions, width, stemHeight, headWidth, dense]);

  const navDisplay = navigation ? navigationDisplay(navigation) : null;

  return (
    <View
      style={[styles.staff, { height: totalHeight }]}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {/* Top metadata row: measure number, section badge, key-change pill, expression */}
      {(measureNumber !== undefined || sectionLabel || keyChangeLabel || expressionText) && (
        <View pointerEvents="none" style={styles.topMetaRow}>
          {measureNumber !== undefined && (
            <Text style={styles.measureNum}>
              {isPickup ? 'Lấy đà' : String(measureNumber)}
            </Text>
          )}
          {sectionLabel ? (
            <View style={styles.sectionBadge}>
              <Text numberOfLines={1} style={styles.sectionBadgeText}>{sectionLabel}</Text>
            </View>
          ) : null}
          {keyChangeLabel ? (
            <View style={styles.keyChangeBadge}>
              <Text numberOfLines={1} style={styles.keyChangeText}>
                → {keyChangeLabel}
              </Text>
            </View>
          ) : null}
          {expressionText ? (
            <Text numberOfLines={1} style={styles.expressionText}>
              {expressionText}
            </Text>
          ) : null}
        </View>
      )}

      {/* Navigation mark (Segno / Coda / Fine / D.C. / D.S.) */}
      {navDisplay && (
        <View
          pointerEvents="none"
          style={[
            styles.navBadge,
            navDisplay.alignLeft ? styles.navLeft : styles.navRight,
          ]}
        >
          {navDisplay.isGlyph ? (
            <Text
              style={[
                styles.navGlyph,
                { fontFamily: musicFont, fontSize: dense ? 20 : 23, lineHeight: dense ? 24 : 28 },
              ]}
            >
              {navDisplay.text}
            </Text>
          ) : (
            <Text numberOfLines={1} style={[styles.navText, dense && styles.navTextDense]}>
              {navDisplay.text}
            </Text>
          )}
        </View>
      )}

      {/* Volta ending bracket (1. / 2. / 1,2.) */}
      {ending && (
        <View pointerEvents="none" style={styles.voltaWrap}>
          <View style={styles.voltaLeftHook} />
          <View style={styles.voltaTopLine} />
          {ending === '1' && <View style={styles.voltaRightHook} />}
          <Text style={styles.voltaLabel}>{ending}.</Text>
        </View>
      )}

      {/* 5 horizontal staff lines */}
      {[0, 1, 2, 3, 4].map(line => (
        <View
          key={line}
          pointerEvents="none"
          style={[styles.line, { top: STAFF_TOP + 2 * STEP * line }]}
        />
      ))}

      {/* Left repeat barline (|:) */}
      {hasLeftRepeat && (
        <View pointerEvents="none" style={styles.leftBarGroup}>
          <View style={styles.thickBarLeft} />
          <View style={styles.thinBarLeft} />
          <View style={[styles.repeatDot, { left: 10, top: STAFF_TOP + 16 }]} />
          <View style={[styles.repeatDot, { left: 10, top: STAFF_TOP + 28 }]} />
        </View>
      )}

      {/* Right barline (single, double ||, repeat-end :|, repeat-start |:, repeat-both :|:, final |]) */}
      {effectiveBarlineEnd === 'single' && (
        <View pointerEvents="none" style={styles.barline} />
      )}
      {effectiveBarlineEnd === 'double' && (
        <>
          <View pointerEvents="none" style={[styles.barline, { right: 4 }]} />
          <View pointerEvents="none" style={styles.barline} />
        </>
      )}
      {effectiveBarlineEnd === 'final' && (
        <>
          <View pointerEvents="none" style={[styles.barline, { right: 5 }]} />
          <View pointerEvents="none" style={styles.finalBarline} />
        </>
      )}
      {effectiveBarlineEnd === 'repeat-end' && (
        <>
          <View pointerEvents="none" style={[styles.repeatDot, { right: 10, top: STAFF_TOP + 16 }]} />
          <View pointerEvents="none" style={[styles.repeatDot, { right: 10, top: STAFF_TOP + 28 }]} />
          <View pointerEvents="none" style={[styles.barline, { right: 5 }]} />
          <View pointerEvents="none" style={styles.finalBarline} />
        </>
      )}
      {effectiveBarlineEnd === 'repeat-start' && (
        <>
          <View pointerEvents="none" style={[styles.finalBarline, { right: 5 }]} />
          <View pointerEvents="none" style={[styles.barline, { right: 2 }]} />
        </>
      )}
      {effectiveBarlineEnd === 'repeat-both' && (
        <>
          <View pointerEvents="none" style={[styles.repeatDot, { right: 14, top: STAFF_TOP + 16 }]} />
          <View pointerEvents="none" style={[styles.repeatDot, { right: 14, top: STAFF_TOP + 28 }]} />
          <View pointerEvents="none" style={[styles.barline, { right: 9 }]} />
          <View pointerEvents="none" style={[styles.finalBarline, { right: 4 }]} />
          <View pointerEvents="none" style={[styles.barline, { right: 1 }]} />
        </>
      )}

      {/* Clef, key signature, and time signature (engraved using selected SMuFL music font) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {showClef && (
          <Text
            style={[
              styles.musicGlyph,
              smuflBox(musicFont, clefSize, STAFF_TOP + 36),
              { left: leftRepeatOffset + (dense ? 2 : 4) },
            ]}
          >
            {'\uE050'}
          </Text>
        )}

        {showKeySignature &&
          keyAccCount > 0 &&
          Array.from({ length: keyAccCount }, (_, idx) => {
            const step = fifths > 0 ? SHARP_TREBLE_STEPS[idx] : FLAT_TREBLE_STEPS[idx];
            const y = pitchY(step);
            const glyph = fifths > 0 ? '\uE262' : '\uE260';
            return (
              <Text
                key={idx}
                style={[
                  styles.musicGlyph,
                  smuflBox(musicFont, keyAccFontSize, y),
                  { left: keyStart + idx * keySpacing },
                ]}
              >
                {glyph}
              </Text>
            );
          })}

        {showMeter && (
          <>
            <Text
              style={[
                styles.musicGlyph,
                styles.meterDigit,
                smuflBox(musicFont, timeSigSize, STAFF_TOP + 12),
                { left: meterStart, width: meterWidth },
              ]}
            >
              {timeSigGlyph(meterTop)}
            </Text>
            <Text
              style={[
                styles.musicGlyph,
                styles.meterDigit,
                smuflBox(musicFont, timeSigSize, STAFF_TOP + 36),
                { left: meterStart, width: meterWidth },
              ]}
            >
              {timeSigGlyph(meterBottom)}
            </Text>
          </>
        )}
      </View>

      {/* SVG vector engraving overlay: beams, triplet brackets, curved ties/slurs, hairpins, lyric melisma extenders */}
      {width > 0 && (
        <Svg
          pointerEvents="none"
          width={width}
          height={totalHeight}
          style={StyleSheet.absoluteFill}
        >
          {/* 1. Beamed stems + primary & secondary beam bars */}
          {beamGroups.map((group, gIdx) => {
            const firstInfo = beamedStemMap.get(group.indices[0]);
            const lastInfo = beamedStemMap.get(group.indices[group.indices.length - 1]);
            if (!firstInfo || !lastInfo) return null;
            const beamOffset = group.stemUp ? 5.5 : -5.5;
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
                      stroke={palette.ink}
                      strokeWidth={1.5}
                    />
                  );
                })}
                <Line
                  x1={firstInfo.stemX - 0.6}
                  y1={firstInfo.beamY}
                  x2={lastInfo.stemX + 0.6}
                  y2={lastInfo.beamY}
                  stroke={palette.ink}
                  strokeWidth={3.6}
                  strokeLinecap="butt"
                />
                {group.secondarySegments.map((seg, sIdx) => {
                  const fromInfo = beamedStemMap.get(seg.from);
                  const toInfo = beamedStemMap.get(seg.to);
                  if (!fromInfo || !toInfo) return null;
                  if (seg.stub) {
                    const stubLen = dense ? 7 : 9;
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
                        stroke={palette.ink}
                        strokeWidth={3}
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
                      stroke={palette.ink}
                      strokeWidth={3}
                    />
                  );
                })}
              </G>
            );
          })}

          {/* 2. Triplet brackets & italic '3' */}
          {tupletBrackets.map((tb, tIdx) => {
            const firstIdx = tb.indices[0];
            const lastIdx = tb.indices[tb.indices.length - 1];
            const x1 = positions[firstIdx] - 4;
            const x2 = positions[lastIdx] + 4;
            const midX = (x1 + x2) / 2;

            if (tb.isBeamed) {
              const firstInfo = beamedStemMap.get(firstIdx);
              const lastInfo = beamedStemMap.get(lastIdx);
              const midBeamY =
                firstInfo && lastInfo
                  ? (firstInfo.beamY + lastInfo.beamY) / 2
                  : STAFF_TOP - 8;
              const textY = tb.stemUp ? midBeamY - 5 : midBeamY + 13;
              return (
                <SvgText
                  key={`tup-${tIdx}`}
                  x={midX}
                  y={textY}
                  fontSize={dense ? 10.5 : 11.5}
                  fontWeight="700"
                  fontStyle="italic"
                  fill={palette.ink}
                  textAnchor="middle"
                >
                  3
                </SvgText>
              );
            }

            // Unbeamed triplet (e.g. 3 quarter notes or rest + 2 eighths): draw clean bracket + 3
            let minY = STAFF_TOP - 8;
            for (const idx of tb.indices) {
              const p = entries[idx].pitch;
              if (p) {
                const ny = pitchY(p.step) - (p.step < 6 ? stemHeight + 8 : 14);
                if (ny < minY) minY = ny;
              }
            }
            const bracketY = Math.max(36, minY);
            const hookH = 5;
            return (
              <G key={`tup-b-${tIdx}`}>
                <Line x1={x1} y1={bracketY + hookH} x2={x1} y2={bracketY} stroke={palette.ink} strokeWidth={1.1} />
                <Line x1={x1} y1={bracketY} x2={Math.max(x1, midX - 7)} y2={bracketY} stroke={palette.ink} strokeWidth={1.1} />
                <Line x1={Math.min(x2, midX + 7)} y1={bracketY} x2={x2} y2={bracketY} stroke={palette.ink} strokeWidth={1.1} />
                <Line x1={x2} y1={bracketY} x2={x2} y2={bracketY + hookH} stroke={palette.ink} strokeWidth={1.1} />
                <SvgText
                  x={midX}
                  y={bracketY + 4}
                  fontSize={dense ? 10.5 : 11.5}
                  fontWeight="700"
                  fontStyle="italic"
                  fill={palette.ink}
                  textAnchor="middle"
                >
                  3
                </SvgText>
              </G>
            );
          })}

          {/* 3. Incoming cross-bar tie half-arc */}
          {carriedTiePitch && entries[0]?.pitch && (
            (() => {
              const xEnd = positions[0] - 5;
              const xStart = Math.max(2, xEnd - (dense ? 16 : 22));
              const noteY = pitchY(entries[0].pitch!.step);
              const stemUp = entries[0].pitch!.step < 6;
              const baseY = stemUp ? noteY + 7 : noteY - 7;
              const ctrlY = stemUp ? baseY + 7 : baseY - 7;
              return (
                <Path
                  d={`M ${xStart} ${baseY} Q ${(xStart + xEnd) / 2} ${ctrlY} ${xEnd} ${baseY}`}
                  stroke={palette.ink}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  fill="none"
                />
              );
            })()
          )}

          {/* 4. Intra-measure & outgoing cross-bar ties (smooth Bezier) */}
          {entries.map((entry, idx) => {
            if (!entry.tieToNext || !entry.pitch) return null;
            const isLast = idx === entries.length - 1;
            const connectsIntra = !isLast && samePitch(entry.pitch, entries[idx + 1]?.pitch);
            const connectsCross = isLast && outgoingTieCrossBar;
            if (!connectsIntra && !connectsCross && !isLast) return null;

            const x1 = positions[idx] + 6;
            const x2 = connectsIntra
              ? positions[idx + 1] - 6
              : width - 2;
            if (x2 <= x1 + 4) return null;

            const noteY = pitchY(entry.pitch.step);
            const stemInfo = beamedStemMap.get(idx);
            const stemUp = stemInfo ? stemInfo.stemUp : entry.pitch.step < 6;
            const baseY = stemUp ? noteY + 7 : noteY - 7;
            const arch = Math.min(11, Math.max(6, (x2 - x1) * 0.16));
            const ctrlY = stemUp ? baseY + arch : baseY - arch;

            return (
              <Path
                key={`tie-${idx}`}
                d={`M ${x1} ${baseY} Q ${(x1 + x2) / 2} ${ctrlY} ${x2} ${baseY}`}
                stroke={palette.ink}
                strokeWidth={1.8}
                strokeLinecap="round"
                fill="none"
              />
            );
          })}

          {/* 5. Curved Bezier Slurs (intra-measure & cross-bar) */}
          {slurSegments.map((seg, sIdx) => {
            const x1 =
              seg.startEntry !== null && positions[seg.startEntry] !== undefined
                ? positions[seg.startEntry] + 2
                : 2;
            const x2 =
              seg.endEntry !== null && positions[seg.endEntry] !== undefined
                ? positions[seg.endEntry] - 2
                : width - 2;
            if (x2 <= x1 + 6) return null;

            const startEntryObj =
              seg.startEntry !== null ? entries[seg.startEntry] : entries[0];
            const endEntryObj =
              seg.endEntry !== null ? entries[seg.endEntry] : entries[entries.length - 1];
            const y1Base = startEntryObj?.pitch ? pitchY(startEntryObj.pitch.step) : STAFF_TOP + 24;
            const y2Base = endEntryObj?.pitch ? pitchY(endEntryObj.pitch.step) : STAFF_TOP + 24;

            const y1 = seg.above ? Math.min(y1Base - 12, STAFF_TOP - 2) : Math.max(y1Base + 12, STAFF_TOP + 52);
            const y2 = seg.above ? Math.min(y2Base - 12, STAFF_TOP - 2) : Math.max(y2Base + 12, STAFF_TOP + 52);
            const arch = Math.min(16, Math.max(9, (x2 - x1) * 0.14));
            const midY = (y1 + y2) / 2 + (seg.above ? -arch : arch);

            return (
              <Path
                key={`slur-${sIdx}`}
                d={`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${midY} ${x2} ${y2}`}
                stroke={palette.ink}
                strokeWidth={1.9}
                strokeLinecap="round"
                fill="none"
              />
            );
          })}

          {/* 6. Hairpins (< crescendo / > diminuendo) with continuous cross-bar spread */}
          {hairpinSegments.map((hp, hIdx) => {
            const x1 =
              hp.startEntry !== null && positions[hp.startEntry] !== undefined
                ? positions[hp.startEntry] - 4
                : 2;
            const x2 =
              hp.endEntry !== null && positions[hp.endEntry] !== undefined
                ? positions[hp.endEntry] + 10
                : width - 2;
            if (x2 <= x1 + 8) return null;
            const cy = STAFF_TOP + 68;
            const fullSpread = 5.5;
            const midSpread = 2.8;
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
                <Line x1={x1} y1={cy - leftSpread} x2={x2} y2={cy - rightSpread} stroke={palette.ink} strokeWidth={1.3} />
                <Line x1={x1} y1={cy + leftSpread} x2={x2} y2={cy + rightSpread} stroke={palette.ink} strokeWidth={1.3} />
              </G>
            );
          })}

          {/* 7. Melisma lyric extender lines (___) under slurred & tied continuation notes */}
          {showLyrics &&
            lyricExtenders &&
            entries.map((entry, idx) => {
              const ext = lyricExtenders[idx];
              if (!ext || !entry.lyrics || entry.lyrics.length === 0) return null;
              const endX = ext.continuesPastBar
                ? width - 3
                : ext.endEntryInMeasure !== null && positions[ext.endEntryInMeasure] !== undefined
                  ? positions[ext.endEntryInMeasure] + 6
                  : positions[idx];

              return Array.from({ length: visibleVerses }, (_, vIdx) => {
                const syl = entry.lyrics?.[vIdx]?.trim();
                if (!syl || syl.endsWith('-')) return null;
                const halfWord = Math.max(10, syl.length * (dense ? 3.2 : 3.8)) + 3;
                const startX = positions[idx] + halfWord;
                if (endX <= startX + 4) return null;
                const lineY = LYRICS_TOP + vIdx * LYRIC_ROW_HEIGHT + (dense ? 13 : 14);
                return (
                  <Line
                    key={`ext-${idx}-${vIdx}`}
                    x1={startX}
                    y1={lineY}
                    x2={endX}
                    y2={lineY}
                    stroke={palette.ink}
                    strokeWidth={1.1}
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
                activeVerse === vIdx && styles.verseIndexActive,
                { top: LYRICS_TOP + vIdx * LYRIC_ROW_HEIGHT },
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
            { top: STAFF_TOP - 26, height: (showLyrics ? LYRICS_TOP : totalHeight) - (STAFF_TOP - 26) },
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
            const absoluteY = localY + (STAFF_TOP - 26);
            const rawStep = Math.round(10 - (absoluteY - STAFF_TOP) / STEP);
            const step = Math.min(INPUT_HIGHEST_STEP, Math.max(INPUT_LOWEST_STEP, rawStep));
            const alter = defaultAlterForStep(step, fifths);
            onAdd({ step, alter });
          }}
        />
      )}

      {/* Notes, rests, articulations, fermata, ornaments, breath marks, dynamics, chords, and lyrics */}
      {width > 0 &&
        entries.map((entry, index) => {
          const x = positions[index];
          const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch.step);
          const active = index === selectedEntry;
          const durationMeta = DURATIONS.find(item => item.ticks === entry.duration);
          const beamed = beamedStemMap.get(index);
          const stemUp = beamed
            ? beamed.stemUp
            : entry.pitch !== null && entry.pitch.step < 6;
          const displayedAcc = displayedAccidentals[index];
          const ledgers = entry.pitch !== null ? ledgerStepsFor(entry.pitch.step) : [];
          const isLineNote = entry.pitch !== null && Math.abs(entry.pitch.step) % 2 === 0;
          const flag =
            entry.pitch !== null && !beamed ? flagGlyph(entry.duration, stemUp) : null;

          // Stem X coordinates relative to symbol box (width = 22, center = 11)
          const stemLeft = stemUp ? 11 + headWidth / 2 - 1.5 : 11 - headWidth / 2;
          const stemTop = stemUp ? 36 - stemHeight : 36;
          const flagBaselineY = stemUp ? stemTop + 1 : stemTop + stemHeight - 1;

          // Articulation Y placed opposite stem side
          const artY = stemUp ? y + 13 : y - 13;
          const fermataY = Math.min(y - 22, STAFF_TOP - 11);
          const ornamentY = Math.min(y - 18, STAFF_TOP - 9);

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
                    { left: Math.max(2, x - (dense ? 10 : 14)) },
                    active && styles.chordPillActive,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.chordText, dense && styles.chordTextDense]}
                  >
                    {entry.chord}
                  </Text>
                </Pressable>
              ) : null}

              {/* Fermata above note or rest */}
              {entry.fermata && (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.musicGlyph,
                    styles.centerGlyph,
                    smuflBox(musicFont, dense ? 24 : 28, fermataY),
                    { left: x - 14, width: 28 },
                  ]}
                >
                  {'\uE4C0'}
                </Text>
              )}

              {/* Ornament above note (trill, mordent, turn) */}
              {entry.ornament && (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.musicGlyph,
                    styles.centerGlyph,
                    smuflBox(musicFont, dense ? 22 : 25, entry.fermata ? ornamentY - 12 : ornamentY),
                    { left: x - 14, width: 28 },
                  ]}
                >
                  {ornamentGlyph(entry.ornament)}
                </Text>
              )}

              {/* Articulation (staccato, accent, tenuto, marcato) */}
              {entry.articulation && entry.pitch !== null && (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.musicGlyph,
                    styles.centerGlyph,
                    smuflBox(musicFont, dense ? 22 : 26, artY),
                    { left: x - 12, width: 24 },
                  ]}
                >
                  {articulationGlyph(entry.articulation)}
                </Text>
              )}

              {/* Breath mark (,) or Caesura (//) after note */}
              {entry.breathAfter && (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.musicGlyph,
                    smuflBox(musicFont, dense ? 24 : 28, STAFF_TOP - 2),
                    { left: x + (dense ? 10 : 13) },
                  ]}
                >
                  {breathGlyph(entry.breathAfter)}
                </Text>
              )}

              {/* Dynamic marking (pp, p, mp, mf, f, ff, sfz) below staff */}
              {entry.dynamic && (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.musicGlyph,
                    styles.centerGlyph,
                    smuflBox(musicFont, dense ? 22 : 25, STAFF_TOP + 68),
                    { left: x - 16, width: 32 },
                  ]}
                >
                  {dynamicGlyph(entry.dynamic)}
                </Text>
              )}

              {/* Note or rest symbol */}
              <Pressable
                disabled={!onSelect}
                accessible={!!onSelect}
                accessibilityRole={onSelect ? 'button' : undefined}
                accessibilityLabel={`${entry.pitch === null ? 'Dấu lặng' : pitchLabel(entry.pitch)} ${durationName(entry.duration, entry.dotted, entry.tuplet)}`}
                accessibilityState={{ selected: active }}
                onPress={() => onSelect?.(index)}
                style={[
                  styles.symbol,
                  { left: x - 11, top: y - 36 },
                  active && styles.selected,
                ]}
              >
                {entry.pitch === null ? (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <Text
                      style={[
                        styles.musicGlyph,
                        styles.restGlyph,
                        smuflBox(musicFont, restFontSize, 36),
                      ]}
                    >
                      {durationMeta?.rest}
                    </Text>
                    {entry.dotted && <View style={styles.restDot} />}
                  </View>
                ) : (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    {/* Displayed accidental */}
                    {displayedAcc !== null && (
                      <Text
                        style={[
                          styles.musicGlyph,
                          smuflBox(musicFont, accFontSize, 36),
                          { left: dense ? -8 : -10 },
                        ]}
                      >
                        {accidentalGlyph(displayedAcc)}
                      </Text>
                    )}

                    {/* Ledger lines (multi-level for low/high notes) */}
                    {ledgers.map(ledgerStep => (
                      <View
                        key={ledgerStep}
                        style={[
                          styles.ledger,
                          { top: 36 + (entry.pitch!.step - ledgerStep) * STEP },
                        ]}
                      />
                    ))}

                    {/* Engraved SMuFL Notehead */}
                    <Text
                      style={[
                        styles.musicGlyph,
                        styles.noteheadGlyph,
                        smuflBox(musicFont, noteFontSize, 36),
                      ]}
                    >
                      {noteheadGlyph(entry.duration)}
                    </Text>

                    {/* Augmentation dot */}
                    {entry.dotted && (
                      <View
                        style={[
                          styles.dot,
                          {
                            left: dense ? 17 : 19,
                            top: isLineNote ? 31 : 34,
                          },
                        ]}
                      />
                    )}

                    {/* Stem & Engraved SMuFL Flag (only for unbeamed notes; beamed stems are drawn in SVG) */}
                    {entry.duration < 16 && !beamed && (
                      <>
                        <View
                          style={[
                            styles.stem,
                            {
                              left: stemLeft,
                              top: stemTop,
                              height: stemHeight,
                            },
                          ]}
                        />
                        {flag && (
                          <Text
                            style={[
                              styles.musicGlyph,
                              smuflBox(musicFont, noteFontSize, flagBaselineY),
                              { left: stemLeft + 0.5 },
                            ]}
                          >
                            {flag}
                          </Text>
                        )}
                      </>
                    )}
                  </View>
                )}
              </Pressable>

              {/* Lyrics rows below the staff */}
              {showLyrics &&
                entry.pitch !== null &&
                entry.lyrics &&
                entry.lyrics.length > 0 &&
                Array.from({ length: visibleVerses }, (_, vIdx) => {
                  const syllable = entry.lyrics?.[vIdx]?.trim();
                  if (!syllable) return null;
                  const leftBound = index === 0 ? 1 : (positions[index - 1] + x) / 2;
                  const rightBound =
                    index + 1 < entries.length ? (x + positions[index + 1]) / 2 : width - 1;
                  const maxHalf = Math.max(11, Math.min(x - leftBound, rightBound - x, 36));
                  const boxLeft = Math.max(1, x - maxHalf);
                  const boxWidth = Math.min(width - boxLeft - 1, maxHalf * 2);
                  return (
                    <Pressable
                      key={vIdx}
                      disabled={!onSelect}
                      onPress={() => onSelect?.(index)}
                      style={[
                        styles.lyricCell,
                        {
                          left: boxLeft,
                          top: LYRICS_TOP + vIdx * LYRIC_ROW_HEIGHT,
                          width: boxWidth,
                        },
                        active && activeVerse === vIdx && styles.lyricCellActive,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.lyricText,
                          dense && styles.lyricTextDense,
                          active && styles.lyricTextActive,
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
    </View>
  );
}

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
  navGlyph: {
    color: ink,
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
    top: 14,
    height: 12,
    zIndex: 2,
  },
  voltaTopLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1.4,
    backgroundColor: ink,
  },
  voltaLeftHook: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1.4,
    height: 11,
    backgroundColor: ink,
  },
  voltaRightHook: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 1.4,
    height: 11,
    backgroundColor: ink,
  },
  voltaLabel: {
    position: 'absolute',
    left: 4,
    top: 1,
    fontSize: 10,
    fontFamily: fonts.strong,
    color: ink,
    lineHeight: 12,
  },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#657973',
  },
  leftBarGroup: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 16,
  },
  thickBarLeft: {
    position: 'absolute',
    left: 0,
    top: STAFF_TOP,
    width: 3,
    height: 49,
    backgroundColor: ink,
  },
  thinBarLeft: {
    position: 'absolute',
    left: 5,
    top: STAFF_TOP,
    width: 1,
    height: 49,
    backgroundColor: '#657973',
  },
  repeatDot: {
    position: 'absolute',
    width: 3.8,
    height: 3.8,
    borderRadius: 2,
    backgroundColor: ink,
  },
  barline: {
    position: 'absolute',
    right: 0,
    top: STAFF_TOP,
    width: 1,
    height: 49,
    backgroundColor: '#657973',
  },
  finalBarline: {
    position: 'absolute',
    right: 0,
    top: STAFF_TOP,
    width: 3,
    height: 49,
    backgroundColor: ink,
  },
  musicGlyph: {
    position: 'absolute',
    color: ink,
  },
  centerGlyph: {
    textAlign: 'center',
  },
  meterDigit: {
    textAlign: 'center',
  },
  tapArea: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  chordPill: {
    position: 'absolute',
    top: 20,
    paddingHorizontal: 4,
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
    fontSize: 12.5,
    lineHeight: 16,
  },
  chordTextDense: {
    fontSize: 11,
    lineHeight: 14,
  },
  symbol: {
    position: 'absolute',
    width: 22,
    height: 72,
    borderRadius: 6,
    zIndex: 4,
  },
  selected: {
    backgroundColor: accentSoft,
  },
  restGlyph: {
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  noteheadGlyph: {
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  restDot: {
    position: 'absolute',
    left: 18,
    top: 34,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ink,
  },
  ledger: {
    position: 'absolute',
    left: 2,
    right: 2,
    height: 1,
    backgroundColor: ink,
  },
  dot: {
    position: 'absolute',
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: ink,
  },
  stem: {
    position: 'absolute',
    width: 1.5,
    backgroundColor: ink,
  },
  verseIndex: {
    position: 'absolute',
    left: 4,
    fontSize: 10,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 18,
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
    fontSize: 12,
    lineHeight: 18,
    color: ink,
    textAlign: 'center',
  },
  lyricTextDense: {
    fontSize: 10.5,
    lineHeight: 16,
  },
  lyricTextActive: {
    color: accent,
    fontFamily: fonts.strong,
  },
});
