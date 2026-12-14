import { computeBeamGroups } from './beaming';
import {
  computeDisplayedAccidentals,
  effectiveKeyAtMeasure,
  entryTicks,
  getCarriedTiePitch,
  samePitch,
} from './theory';
import type { BarlineEnd, Entry, Measure, Score } from './types';

export type StaffScale = 'compact' | 'normal' | 'large';
export type MeasuresPerRowMode = 'auto' | 2 | 3 | 4 | 5 | 6;

export type MeasureLayoutOptions = {
  showClef: boolean;
  showKeySignature: boolean;
  showMeter: boolean;
  showChords: boolean;
  showLyrics: boolean;
  stepPx: number;
  lyricFontSize: number;
  chordFontSize: number;
  isLastInScore: boolean;
};

export type MeasureMetrics = {
  measureIndex: number;
  prefixWidth: number;
  rightPadding: number;
  minWidth: number;
  minPositions: number[];
  springs: number[];
  leftNeeds: number[];
  rightNeeds: number[];
  lyricWidths: number[];
  hasCarriedTie: boolean;
  hasOutgoingCrossBarTie: boolean;
};

export type PackedRow = {
  measureIndices: number[];
  metrics: MeasureMetrics[];
  totalMinWidth: number;
};

export type PackedSheetLayout = {
  rows: PackedRow[];
  needsHorizontalScroll: boolean;
  contentWidth: number;
  stepPx: number;
  lyricFontSize: number;
  chordFontSize: number;
};

const NARROW_CHARS = new Set([
  'i', 'ì', 'í', 'ỉ', 'ĩ', 'ị',
  'l', 't', 'f', 'j', 'r', 'I',
  '.', ',', ':', ';', '!', '\'', '`', '-',
]);
const WIDE_CHARS = new Set([
  'm', 'w', 'M', 'W', 'G', 'O', 'Ô', 'Ơ', 'Q', 'Đ', 'N', 'H', 'U', 'Ư',
]);

/**
 * Resolves the diatonic half-space size (`stepPx`) based on user scale preference and viewport width.
 * 5-line staff height = 8 * stepPx (e.g. stepPx = 5 -> 40px staff on phones; stepPx = 6 -> 48px on wide).
 */
export function resolveStepPx(scale: StaffScale, containerWidth: number): number {
  const base = containerWidth < 600 ? 5.0 : 6.0;
  const mult = scale === 'compact' ? 0.85 : scale === 'large' ? 1.15 : 1.0;
  const raw = base * mult;
  return Math.max(4.2, Math.min(7.0, Math.round(raw * 2) / 2));
}

export function resolveLyricFontSize(scale: StaffScale, containerWidth: number): number {
  const base = containerWidth < 600 ? 11.0 : 12.0;
  if (scale === 'compact') return Math.max(9.5, base - 1);
  if (scale === 'large') return base + 1.2;
  return base;
}

export function resolveChordFontSize(scale: StaffScale, containerWidth: number): number {
  const base = containerWidth < 600 ? 11.5 : 12.5;
  if (scale === 'compact') return Math.max(10, base - 1);
  if (scale === 'large') return base + 1;
  return base;
}

/**
 * Estimates rendered horizontal width (px) of a Vietnamese lyric syllable or chord symbol
 * without relying on async native text measurement.
 */
export function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  let units = 0;
  for (const ch of trimmed) {
    if (ch === ' ') {
      units += 0.3;
    } else if (NARROW_CHARS.has(ch)) {
      units += 0.34;
    } else if (WIDE_CHARS.has(ch)) {
      units += 0.78;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else {
      units += 0.56;
    }
  }
  const boldMult = bold ? 1.08 : 1.0;
  return Math.ceil(units * fontSize * boldMult) + 4;
}

function widestSyllableForEntry(entry: Entry, visibleVerses: number, lyricFontSize: number): number {
  if (!entry.pitch || !entry.lyrics || entry.lyrics.length === 0 || visibleVerses <= 0) return 0;
  let maxW = 0;
  const limit = Math.min(visibleVerses, entry.lyrics.length);
  for (let v = 0; v < limit; v++) {
    const syl = entry.lyrics[v]?.trim();
    if (!syl) continue;
    const w = estimateTextWidth(syl, lyricFontSize, false);
    if (w > maxW) maxW = w;
  }
  return maxW;
}

function hasOutgoingTieToNextMeasure(score: Score, measureIndex: number): boolean {
  const measure = score.measures[measureIndex];
  const nextMeasure = score.measures[measureIndex + 1];
  if (!measure || !nextMeasure || measure.entries.length === 0 || nextMeasure.entries.length === 0) {
    return false;
  }
  const last = measure.entries[measure.entries.length - 1];
  const nextFirst = nextMeasure.entries[0];
  return Boolean(last?.tieToNext && last.pitch && nextFirst?.pitch && samePitch(last.pitch, nextFirst.pitch));
}

function effectiveBarlineEndFor(score: Score, measureIndex: number, isLastInScore: boolean): BarlineEnd {
  const measure = score.measures[measureIndex];
  const nextMeasure = score.measures[measureIndex + 1];
  if (measure?.barlineEnd) return measure.barlineEnd;
  if (nextMeasure?.keyChange) return 'double';
  return isLastInScore ? 'final' : 'single';
}

/**
 * Computes elastic horizontal geometry & minimum width for a single measure,
 * accounting for clef/key/meter prefix, note symbols, accidentals, dots, flags,
 * Vietnamese lyric syllable widths across all verses, chords, and cross-bar tie breathing room.
 */
export function computeMeasureMetrics(
  score: Score,
  measureIndex: number,
  options: MeasureLayoutOptions,
): MeasureMetrics {
  const measure: Measure = score.measures[measureIndex] ?? { entries: [] };
  const entries = measure.entries;
  const step = options.stepPx;
  const scaleRatio = step / 6.0;

  const effectiveKey = effectiveKeyAtMeasure(score, measureIndex);
  const keyAccCount = options.showKeySignature ? Math.abs(effectiveKey.fifths) : 0;
  const hasLeftRepeat = measure.barlineStart === 'repeat-start';
  const leftRepeatWidth = hasLeftRepeat ? Math.round(13 * scaleRatio) : 0;
  const clefWidth = options.showClef ? Math.round(28 * scaleRatio) : 0;
  const keySpacing = Math.round(8.2 * scaleRatio);
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + Math.round(4 * scaleRatio) : 0;
  const meterWidth = options.showMeter ? Math.round(20 * scaleRatio) : 0;

  const carriedTiePitch = getCarriedTiePitch(score.measures, measureIndex);
  const hasCarriedTie = Boolean(carriedTiePitch);
  const hasOutgoingCrossBarTie = hasOutgoingTieToNextMeasure(score, measureIndex);

  const basePrefix = leftRepeatWidth + clefWidth + keyWidth + meterWidth;
  const leftMargin =
    basePrefix > 0
      ? Math.round(8 * scaleRatio)
      : hasCarriedTie
        ? Math.round(14 * scaleRatio)
        : Math.round(7 * scaleRatio);
  const prefixWidth = basePrefix + leftMargin;

  const barEnd = effectiveBarlineEndFor(score, measureIndex, options.isLastInScore);
  const barlineWidth =
    barEnd === 'repeat-both'
      ? Math.round(18 * scaleRatio)
      : barEnd === 'repeat-end' || barEnd === 'repeat-start' || barEnd === 'final' || barEnd === 'double'
        ? Math.round(13 * scaleRatio)
        : Math.round(7 * scaleRatio);
  const rightPadding = barlineWidth + (hasOutgoingCrossBarTie ? Math.round(12 * scaleRatio) : Math.round(4 * scaleRatio));

  if (entries.length === 0) {
    return {
      measureIndex,
      prefixWidth,
      rightPadding,
      minWidth: Math.max(prefixWidth + rightPadding + Math.round(48 * scaleRatio), 68),
      minPositions: [],
      springs: [],
      leftNeeds: [],
      rightNeeds: [],
      lyricWidths: [],
      hasCarriedTie,
      hasOutgoingCrossBarTie,
    };
  }

  const displayedAccidentals = computeDisplayedAccidentals(
    entries,
    effectiveKey.fifths,
    carriedTiePitch,
  );
  const beamGroups = computeBeamGroups(entries, score.meter);
  const beamedSet = new Set<number>();
  for (const bg of beamGroups) {
    for (const idx of bg.indices) beamedSet.add(idx);
  }

  const visibleVerses = options.showLyrics ? Math.max(1, Math.min(4, score.verseCount)) : 0;
  const noteHalf = Math.max(5.0, step * 1.05);
  const minLyricGap = Math.max(3, Math.round(4.0 * scaleRatio));

  const leftNeeds: number[] = [];
  const rightNeeds: number[] = [];
  const springs: number[] = [];
  const lyricWidths: number[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const hasAcc = entry.pitch !== null && displayedAccidentals[i] !== null;
    const accNeed = hasAcc ? Math.round(11 * scaleRatio) : 0;
    const dotNeed = entry.dotted ? Math.round(6 * scaleRatio) : 0;
    const flagNeed =
      entry.pitch !== null && entry.duration <= 2 && !beamedSet.has(i)
        ? Math.round(5.5 * scaleRatio)
        : 0;
    const breathNeed = entry.breathAfter ? Math.round(6.5 * scaleRatio) : 0;

    const lyricW = widestSyllableForEntry(entry, visibleVerses, options.lyricFontSize);
    lyricWidths.push(lyricW);
    const lyricHalf = lyricW > 0 ? lyricW / 2 : 0;

    // Soft chord width contribution so adjacent chords do not collide
    const chordW =
      options.showChords && entry.chord
        ? estimateTextWidth(entry.chord, options.chordFontSize, true)
        : 0;
    const chordHalf = chordW > 0 ? Math.min(chordW * 0.42, 20) : 0;

    const leftN = Math.max(noteHalf + accNeed, lyricHalf, chordHalf * 0.65);
    const rightN = Math.max(noteHalf + dotNeed + flagNeed + breathNeed, lyricHalf, chordHalf);

    leftNeeds.push(leftN);
    rightNeeds.push(rightN);

    // Optical rhythmic spring ~ sqrt(ticks), matching LilyPond / MuseScore engraving feel
    const ticks = Math.max(0.5, entryTicks(entry));
    const opticalSpring = Math.round(step * 1.85 * Math.sqrt(ticks));
    springs.push(opticalSpring);
  }

  const minPositions: number[] = [];
  let x = prefixWidth + Math.max(leftNeeds[0], noteHalf + 1.5);
  minPositions.push(x);

  for (let i = 1; i < entries.length; i++) {
    const minDist = rightNeeds[i - 1] + leftNeeds[i] + minLyricGap;
    const dist = Math.max(minDist, springs[i - 1]);
    x += dist;
    minPositions.push(x);
  }

  // Trailing space after the final note before the right barline
  const lastIdx = entries.length - 1;
  const tailSpring = Math.max(
    rightNeeds[lastIdx] + Math.round(2 * scaleRatio),
    Math.round(springs[lastIdx] * 0.55),
  );
  const minWidth = Math.ceil(x + tailSpring + rightPadding);

  return {
    measureIndex,
    prefixWidth,
    rightPadding,
    minWidth,
    minPositions,
    springs,
    leftNeeds,
    rightNeeds,
    lyricWidths,
    hasCarriedTie,
    hasOutgoingCrossBarTie,
  };
}

/**
 * Computes final X coordinates for every entry inside a measure rendered at `actualWidth`,
 * distributing any slack width proportionally to rhythmic springs while preserving minimum lyric spacing.
 */
export function layoutPositionsForWidth(
  metrics: MeasureMetrics,
  actualWidth: number,
): number[] {
  const n = metrics.minPositions.length;
  if (n === 0 || actualWidth <= 0) return [];

  if (actualWidth >= metrics.minWidth) {
    const slack = actualWidth - metrics.minWidth;
    if (slack <= 0.5) return [...metrics.minPositions];

    // Distribute slack across all inter-note intervals + trailing tail proportionally to springs
    const totalSpring = metrics.springs.reduce((sum, s) => sum + s, 0) || 1;
    const out: number[] = [];
    let shift = 0;
    for (let i = 0; i < n; i++) {
      out.push(metrics.minPositions[i] + shift);
      shift += slack * (metrics.springs[i] / totalSpring);
    }
    return out;
  }

  // If container is slightly narrower than minWidth (e.g. ultra-dense single bar),
  // gently compress the note area while keeping prefixWidth intact
  const minNoteSpan = Math.max(1, metrics.minWidth - metrics.prefixWidth - metrics.rightPadding);
  const availSpan = Math.max(12, actualWidth - metrics.prefixWidth - metrics.rightPadding);
  const ratio = availSpan / minNoteSpan;
  return metrics.minPositions.map(
    pos => metrics.prefixWidth + (pos - metrics.prefixWidth) * ratio,
  );
}

/**
 * Packs all measures of a score into system rows with lyrics-aware elastic widths.
 * - `'auto'` mode packs as many measures as comfortably fit in `containerWidth` without overlapping lyrics or notes.
 * - Fixed `2..6` mode keeps exact N measures per row, allocates widths proportionally to each bar's real density,
 *   and enables smooth horizontal scrolling only when a row's true minWidth exceeds `containerWidth`.
 */
export function packMeasuresIntoRows(
  score: Score,
  containerWidth: number,
  setting: MeasuresPerRowMode,
  options: {
    scale: StaffScale;
    showChords: boolean;
    showLyrics: boolean;
  },
): PackedSheetLayout {
  const safeWidth = Math.max(280, containerWidth);
  const stepPx = resolveStepPx(options.scale, safeWidth);
  const lyricFontSize = resolveLyricFontSize(options.scale, safeWidth);
  const chordFontSize = resolveChordFontSize(options.scale, safeWidth);
  const totalMeasures = score.measures.length;

  const measureAt = (mIdx: number, isFirstInRow: boolean): MeasureMetrics => {
    const measure = score.measures[mIdx];
    const isFirstInScore = mIdx === 0;
    const hasMidKeyChange = Boolean(measure?.keyChange && !isFirstInScore);
    return computeMeasureMetrics(score, mIdx, {
      showClef: isFirstInRow,
      showKeySignature: isFirstInRow || hasMidKeyChange,
      showMeter: isFirstInScore,
      showChords: options.showChords,
      showLyrics: options.showLyrics,
      stepPx,
      lyricFontSize,
      chordFontSize,
      isLastInScore: mIdx === totalMeasures - 1,
    });
  };

  // Account for row horizontal padding (10px) + cell borders
  const usableRowWidth = Math.max(260, safeWidth - 12);
  const rows: PackedRow[] = [];

  if (setting === 'auto') {
    const maxPerRow = safeWidth >= 820 ? 5 : safeWidth >= 600 ? 4 : 4;
    let mIdx = 0;
    while (mIdx < totalMeasures) {
      const firstMetrics = measureAt(mIdx, true);
      const rowIndices: number[] = [mIdx];
      const rowMetrics: MeasureMetrics[] = [firstMetrics];
      let sumWidth = firstMetrics.minWidth;
      mIdx++;

      while (mIdx < totalMeasures && rowIndices.length < maxPerRow) {
        const nextMetrics = measureAt(mIdx, false);
        if (sumWidth + nextMetrics.minWidth <= usableRowWidth + 4) {
          rowIndices.push(mIdx);
          rowMetrics.push(nextMetrics);
          sumWidth += nextMetrics.minWidth;
          mIdx++;
        } else {
          break;
        }
      }

      rows.push({
        measureIndices: rowIndices,
        metrics: rowMetrics,
        totalMinWidth: sumWidth,
      });
    }

    // Balance a lonely 1-measure last row if stealing 1 bar from previous row (with >=3 bars) fits comfortably
    if (rows.length >= 2) {
      const last = rows[rows.length - 1];
      const prev = rows[rows.length - 2];
      if (last.measureIndices.length === 1 && prev.measureIndices.length >= 3) {
        const movedIdx = prev.measureIndices[prev.measureIndices.length - 1];
        const newLastFirst = measureAt(movedIdx, true);
        const newLastSecond = measureAt(last.measureIndices[0], false);
        if (newLastFirst.minWidth + newLastSecond.minWidth <= usableRowWidth + 4) {
          prev.measureIndices.pop();
          prev.metrics.pop();
          prev.totalMinWidth = prev.metrics.reduce((s, m) => s + m.minWidth, 0);
          last.measureIndices = [movedIdx, last.measureIndices[0]];
          last.metrics = [newLastFirst, newLastSecond];
          last.totalMinWidth = newLastFirst.minWidth + newLastSecond.minWidth;
        }
      }
    }
  } else {
    const countPerRow = setting;
    for (let i = 0; i < totalMeasures; i += countPerRow) {
      const rowIndices: number[] = [];
      const rowMetrics: MeasureMetrics[] = [];
      let sumWidth = 0;
      for (let j = i; j < Math.min(totalMeasures, i + countPerRow); j++) {
        const met = measureAt(j, j === i);
        rowIndices.push(j);
        rowMetrics.push(met);
        sumWidth += met.minWidth;
      }
      rows.push({
        measureIndices: rowIndices,
        metrics: rowMetrics,
        totalMinWidth: sumWidth,
      });
    }
  }

  const maxRowMinWidth = rows.reduce((mx, r) => Math.max(mx, r.totalMinWidth), 0);
  const needsHorizontalScroll = maxRowMinWidth > usableRowWidth + 4;
  const contentWidth = needsHorizontalScroll ? maxRowMinWidth + 12 : safeWidth;

  return {
    rows,
    needsHorizontalScroll,
    contentWidth,
    stepPx,
    lyricFontSize,
    chordFontSize,
  };
}
