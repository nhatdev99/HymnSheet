import { computeBeamGroups } from './beaming';
import {
  computeDisplayedAccidentals,
  effectiveKeyAtMeasure,
  entryTicks,
  getCarriedTiePitch,
  samePitch,
} from './theory';
import type { BarlineEnd, Entry, Measure, Score } from './types';

export type StaffScale = 'pdf' | 'compact' | 'normal' | 'large';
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
 * 5-line staff height = 8 * stepPx (e.g. stepPx = 3.5 -> 28px PDF-like staff on phones; 5.6 -> 45px).
 */
export function resolveStepPx(scale: StaffScale, containerWidth: number): number {
  const phone = containerWidth < 600;
  if (scale === 'pdf') return phone ? 3.5 : 4.2;
  if (scale === 'compact') return phone ? 4.2 : 5.0;
  if (scale === 'large') return phone ? 5.6 : 6.6;
  return phone ? 4.8 : 5.8;
}

export function resolveLyricFontSize(scale: StaffScale, containerWidth: number): number {
  const phone = containerWidth < 600;
  if (scale === 'pdf') return phone ? 9.2 : 10.2;
  if (scale === 'compact') return phone ? 9.8 : 11.0;
  if (scale === 'large') return phone ? 12.0 : 13.0;
  return phone ? 10.8 : 12.0;
}

export function resolveChordFontSize(scale: StaffScale, containerWidth: number): number {
  const phone = containerWidth < 600;
  if (scale === 'pdf') return phone ? 10.0 : 11.0;
  if (scale === 'compact') return phone ? 10.6 : 11.6;
  if (scale === 'large') return phone ? 12.4 : 13.5;
  return phone ? 11.4 : 12.5;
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
  const isCompactStep = step <= 4.2;
  const clefWidth = options.showClef ? Math.round((isCompactStep ? 24 : 27) * scaleRatio) : 0;
  const keySpacing = Math.round((isCompactStep ? 7.4 : 8.2) * scaleRatio);
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + Math.round(3.5 * scaleRatio) : 0;
  const meterWidth = options.showMeter ? Math.round((isCompactStep ? 17 : 20) * scaleRatio) : 0;

  const carriedTiePitch = getCarriedTiePitch(score.measures, measureIndex);
  const hasCarriedTie = Boolean(carriedTiePitch);
  const hasOutgoingCrossBarTie = hasOutgoingTieToNextMeasure(score, measureIndex);

  const basePrefix = leftRepeatWidth + clefWidth + keyWidth + meterWidth;
  const leftMargin =
    basePrefix > 0
      ? Math.max(3, Math.round((isCompactStep ? 5.5 : 7.5) * scaleRatio))
      : hasCarriedTie
        ? Math.max(6, Math.round(12 * scaleRatio))
        : Math.max(3, Math.round((isCompactStep ? 4.5 : 6.5) * scaleRatio));
  const prefixWidth = basePrefix + leftMargin;

  const barEnd = effectiveBarlineEndFor(score, measureIndex, options.isLastInScore);
  const barlineWidth =
    barEnd === 'repeat-both'
      ? Math.round(17 * scaleRatio)
      : barEnd === 'repeat-end' || barEnd === 'repeat-start' || barEnd === 'final' || barEnd === 'double'
        ? Math.round(12 * scaleRatio)
        : Math.max(4, Math.round(6.5 * scaleRatio));
  const rightPadding =
    barlineWidth +
    (hasOutgoingCrossBarTie
      ? Math.max(5, Math.round(10 * scaleRatio))
      : Math.max(2, Math.round(3.5 * scaleRatio)));

  if (entries.length === 0) {
    return {
      measureIndex,
      prefixWidth,
      rightPadding,
      minWidth: Math.max(prefixWidth + rightPadding + Math.round(44 * scaleRatio), 56),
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
  const noteHalf = Math.max(3.2, step * 0.98);
  const minLyricGap = isCompactStep
    ? Math.max(1.5, Math.round(2.5 * scaleRatio))
    : Math.max(2.5, Math.round(3.6 * scaleRatio));

  const leftNeeds: number[] = [];
  const rightNeeds: number[] = [];
  const springs: number[] = [];
  const lyricWidths: number[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const hasAcc = entry.pitch !== null && displayedAccidentals[i] !== null;
    const accNeed = hasAcc ? Math.round(10.5 * scaleRatio) : 0;
    const dotNeed = entry.dotted ? Math.round(5.5 * scaleRatio) : 0;
    const flagNeed =
      entry.pitch !== null && entry.duration <= 2 && !beamedSet.has(i)
        ? Math.round(5.0 * scaleRatio)
        : 0;
    const breathNeed = entry.breathAfter ? Math.round(6.0 * scaleRatio) : 0;

    const lyricW = widestSyllableForEntry(entry, visibleVerses, options.lyricFontSize);
    lyricWidths.push(lyricW);
    const lyricHalf = lyricW > 0 ? lyricW / 2 : 0;

    // Soft chord width contribution so adjacent chords do not collide
    const chordW =
      options.showChords && entry.chord
        ? estimateTextWidth(entry.chord, options.chordFontSize, true)
        : 0;
    const chordHalf = chordW > 0 ? Math.min(chordW * 0.42, 18) : 0;

    const leftN = Math.max(noteHalf + accNeed, lyricHalf, chordHalf * 0.6);
    const rightN = Math.max(noteHalf + dotNeed + flagNeed + breathNeed, lyricHalf, chordHalf);

    leftNeeds.push(leftN);
    rightNeeds.push(rightN);

    // Optical rhythmic spring ~ sqrt(ticks), tighter at PDF-like compact scales
    const ticks = Math.max(0.5, entryTicks(entry));
    const springMult = isCompactStep ? 1.5 : 1.78;
    const opticalSpring = Math.round(step * springMult * Math.sqrt(ticks));
    springs.push(opticalSpring);
  }

  const minPositions: number[] = [];
  let x = prefixWidth + Math.max(leftNeeds[0], noteHalf + 1.2);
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
    rightNeeds[lastIdx] + Math.round(1.5 * scaleRatio),
    Math.round(springs[lastIdx] * 0.5),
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
 * - Fixed `2..6` mode keeps exact N measures per row, allocates widths proportionally to each bar's real density.
 * - When `fitToWidth` is true (PDF-like screen fit), iteratively scales down staff `stepPx` (down to 2.5px)
 *   while keeping Vietnamese lyrics legible (>= 8.2px) so every row fits 100% of `containerWidth` with zero clipping.
 */
export function packMeasuresIntoRows(
  score: Score,
  containerWidth: number,
  setting: MeasuresPerRowMode,
  options: {
    scale: StaffScale;
    showChords: boolean;
    showLyrics: boolean;
    fitToWidth?: boolean;
  },
): PackedSheetLayout {
  const safeWidth = Math.max(280, containerWidth);
  const usableRowWidth = Math.max(260, safeWidth - 12);
  const totalMeasures = score.measures.length;

  const packAt = (
    stepPx: number,
    lyricFontSize: number,
    chordFontSize: number,
  ): { rows: PackedRow[]; maxRowMinWidth: number } => {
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

    const rows: PackedRow[] = [];

    if (setting === 'auto') {
      const maxPerRow = safeWidth >= 820 ? 5 : 4;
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

      // Balance a lonely 1-measure last row if stealing 1 bar from previous row fits comfortably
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
    return { rows, maxRowMinWidth };
  };

  let stepPx = resolveStepPx(options.scale, safeWidth);
  let lyricFontSize = resolveLyricFontSize(options.scale, safeWidth);
  let chordFontSize = resolveChordFontSize(options.scale, safeWidth);

  let packed = packAt(stepPx, lyricFontSize, chordFontSize);

  // PDF-like Fit-to-Screen solver: shrink staff & notes first while preserving crisp legible Vietnamese lyrics
  if (options.fitToWidth && packed.maxRowMinWidth > usableRowWidth + 2) {
    const minStep = 2.5;
    const minLyric = 8.2;
    const minChord = 8.8;

    for (let iter = 0; iter < 16 && packed.maxRowMinWidth > usableRowWidth + 2; iter++) {
      const canShrinkStep = stepPx > minStep + 0.05;
      const canShrinkLyric = lyricFontSize > minLyric + 0.05;
      if (!canShrinkStep && !canShrinkLyric) break;

      if (canShrinkStep) {
        stepPx = Math.max(minStep, Math.round((stepPx - 0.25) * 100) / 100);
      }
      // Keep lyrics larger than pure proportional zoom; gently trim only after staff shrinks or every 2nd step
      if (canShrinkLyric && (stepPx <= 4.0 || !canShrinkStep)) {
        lyricFontSize = Math.max(minLyric, Math.round((lyricFontSize - 0.3) * 10) / 10);
      }
      if (chordFontSize > minChord + 0.05 && stepPx <= 4.0) {
        chordFontSize = Math.max(minChord, Math.round((chordFontSize - 0.25) * 10) / 10);
      }

      packed = packAt(stepPx, lyricFontSize, chordFontSize);
    }
  }

  const needsHorizontalScroll = options.fitToWidth
    ? false
    : packed.maxRowMinWidth > usableRowWidth + 4;
  const contentWidth = needsHorizontalScroll ? packed.maxRowMinWidth + 12 : safeWidth;

  return {
    rows: packed.rows,
    needsHorizontalScroll,
    contentWidth,
    stepPx,
    lyricFontSize,
    chordFontSize,
  };
}
