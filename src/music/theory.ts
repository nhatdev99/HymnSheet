import { DURATIONS } from './types';
import type {
  Accidental,
  BaseDuration,
  Entry,
  KeySignature,
  Measure,
  Meter,
  Mode,
  Pitch,
} from './types';

export const INPUT_LOWEST_STEP = -3; // G3
export const INPUT_HIGHEST_STEP = 14; // C6
export const MIN_RENDER_STEP = -7; // C3
export const MAX_RENDER_STEP = 18; // G6
export const MAX_VERSES = 4;

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;

// Order of sharps: F C G D A E B
export const SHARP_LETTERS = [3, 0, 4, 1, 5, 2, 6] as const;
// Order of flats: B E A D G C F
export const FLAT_LETTERS = [6, 2, 5, 1, 4, 0, 3] as const;

// Standard treble-clef staff step positions for key signatures (C4 = 0)
export const SHARP_TREBLE_STEPS = [10, 7, 11, 8, 5, 9, 6] as const; // F5, C5, G5, D5, A4, E5, B4
export const FLAT_TREBLE_STEPS = [6, 9, 5, 8, 4, 7, 3] as const; // B4, E5, A4, D5, G4, C5, F4

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function stepToLetterOctave(step: number): { letter: number; octave: number } {
  return {
    letter: mod(step, 7),
    octave: 4 + Math.floor(step / 7),
  };
}

export function naturalMidiForStep(step: number): number {
  const { letter, octave } = stepToLetterOctave(step);
  return 12 * (octave + 1) + LETTER_SEMITONES[letter];
}

export function pitchToMidi(pitch: Pitch): number {
  return naturalMidiForStep(pitch.step) + pitch.alter;
}

export function samePitch(a: Pitch | null | undefined, b: Pitch | null | undefined): boolean {
  if (!a || !b) return false;
  return a.step === b.step && a.alter === b.alter;
}

export function accidentalAscii(alter: Accidental): string {
  if (alter === 1) return '#';
  if (alter === -1) return 'b';
  return '';
}

export function accidentalSymbol(alter: Accidental): string {
  if (alter === 1) return '♯';
  if (alter === -1) return '♭';
  return '♮';
}

/** International note label, e.g. C4, F#4, Bb4 */
export function pitchLabel(pitch: Pitch): string {
  const { letter, octave } = stepToLetterOctave(pitch.step);
  return `${LETTERS[letter]}${accidentalAscii(pitch.alter)}${octave}`;
}

/** International natural step label, e.g. G3, C4, C6 */
export function stepLabel(step: number): string {
  const { letter, octave } = stepToLetterOctave(step);
  return `${LETTERS[letter]}${octave}`;
}

export function keyAlterationForLetter(fifths: number, letter: number): Accidental {
  const f = Math.max(-7, Math.min(7, Math.trunc(fifths)));
  if (f > 0) {
    return SHARP_LETTERS.slice(0, f).includes(letter as (typeof SHARP_LETTERS)[number]) ? 1 : 0;
  }
  if (f < 0) {
    return FLAT_LETTERS.slice(0, -f).includes(letter as (typeof FLAT_LETTERS)[number]) ? -1 : 0;
  }
  return 0;
}

export function defaultAlterForStep(step: number, fifths: number): Accidental {
  const { letter } = stepToLetterOctave(step);
  return keyAlterationForLetter(fifths, letter);
}

export function keyTonic(key: KeySignature): { letter: number; alter: Accidental; pc: number; name: string } {
  const majorLetter = mod(key.fifths * 4, 7);
  const letter = key.mode === 'major' ? majorLetter : mod(majorLetter - 2, 7);
  const alter = keyAlterationForLetter(key.fifths, letter);
  const pc = mod(LETTER_SEMITONES[letter] + alter, 12);
  const name = `${LETTERS[letter]}${accidentalAscii(alter)}`;
  return { letter, alter, pc, name };
}

/** International key label, e.g. "C Major", "G Major", "F# Minor", "Bb Major" */
export function keyLabel(key: KeySignature): string {
  const tonic = keyTonic(key);
  return `${tonic.name} ${key.mode === 'major' ? 'Major' : 'Minor'}`;
}

export function shortKeyLabel(key: KeySignature): string {
  const tonic = keyTonic(key);
  return key.mode === 'major' ? tonic.name : `${tonic.name}m`;
}

/** Preferred circle-of-fifths value for each pitch class (0..11) to avoid 7-accidental keys */
const PREFERRED_MAJOR_FIFTHS: readonly number[] = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const PREFERRED_MINOR_FIFTHS: readonly number[] = [-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2];

export function preferredFifthsForPitchClass(pc: number, mode: Mode): number {
  const idx = mod(pc, 12);
  return mode === 'major' ? PREFERRED_MAJOR_FIFTHS[idx] : PREFERRED_MINOR_FIFTHS[idx];
}

export const MAJOR_KEY_OPTIONS: readonly KeySignature[] = Array.from({ length: 12 }, (_, pc) => ({
  fifths: PREFERRED_MAJOR_FIFTHS[pc],
  mode: 'major' as const,
}));

export const MINOR_KEY_OPTIONS: readonly KeySignature[] = Array.from({ length: 12 }, (_, pc) => ({
  fifths: PREFERRED_MINOR_FIFTHS[pc],
  mode: 'minor' as const,
}));

export const KEY_OPTIONS: readonly KeySignature[] = [...MAJOR_KEY_OPTIONS, ...MINOR_KEY_OPTIONS];

/**
 * Respell a MIDI pitch to a clean { step, alter } within -1..+1 based on key signature preference.
 */
export function midiToPitch(midi: number, preferFlats: boolean): Pitch {
  const pc = mod(midi, 12);
  const octave = Math.floor(midi / 12) - 1;
  const sharpMap: readonly [number, Accidental][] = [
    [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0],
    [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0],
  ];
  const flatMap: readonly [number, Accidental][] = [
    [0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0],
    [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0],
  ];
  const [letter, alter] = preferFlats ? flatMap[pc] : sharpMap[pc];
  return {
    step: (octave - 4) * 7 + letter,
    alter,
  };
}

/** Parse international pitch strings like "C4", "F#4", "Bb4", "G3" */
export function parsePitchString(raw: string): Pitch | null {
  const cleaned = raw.trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/♮/g, '');
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(cleaned);
  if (!match) return null;
  const letter = LETTERS.indexOf(match[1].toUpperCase() as (typeof LETTERS)[number]);
  if (letter === -1) return null;
  const alter: Accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);
  const step = (octave - 4) * 7 + letter;
  return { step, alter };
}

export function meterParts(meter: Meter): { top: number; bottom: number } {
  const [top, bottom] = meter.split('/').map(Number);
  return { top, bottom };
}

/** Measure capacity in 16th-note ticks (quarter note = 4 ticks) */
export function meterTicks(meter: Meter): number {
  switch (meter) {
    case '2/4': return 8;
    case '3/4': return 12;
    case '4/4': return 16;
    case '6/8': return 12;
  }
}

export function canDotDuration(duration: BaseDuration): boolean {
  return duration === 8 || duration === 4 || duration === 2;
}

export function entryTicks(entry: Pick<Entry, 'duration' | 'dotted' | 'tuplet'>): number {
  const base =
    entry.dotted && canDotDuration(entry.duration)
      ? (entry.duration * 3) / 2
      : entry.duration;
  return entry.tuplet === 3 ? (base * 2) / 3 : base;
}

export function measureLength(entries: Entry[]): number {
  const raw = entries.reduce((sum, entry) => sum + entryTicks(entry), 0);
  const nearestQuarter = Math.round(raw * 4) / 4;
  if (Math.abs(raw - nearestQuarter) < 1e-4) {
    return nearestQuarter;
  }
  return Math.round(raw * 1000) / 1000;
}

export function fitsMeasure(entries: Entry[], meter: Meter): boolean {
  return measureLength(entries) <= meterTicks(meter) + 1e-4;
}

export function formatBeatCount(ticks: number, meter: Meter): string {
  if (meter === '6/8') {
    const eighths = ticks / 2;
    const rounded = Math.round(eighths * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}/6 phách (1/8)`;
  }
  const quarters = ticks / 4;
  const total = meterTicks(meter) / 4;
  const rounded = Math.round(quarters * 100) / 100;
  const display = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
  return `${display}/${total} phách`;
}

export function durationName(duration: BaseDuration, dotted?: boolean, tuplet?: 3): string {
  const base = DURATIONS.find(item => item.ticks === duration)?.name ?? '';
  const dotPart = dotted && canDotDuration(duration) ? `${base} chấm dôi` : base;
  return tuplet === 3 ? `${dotPart} (chùm ba)` : dotPart;
}

/**
 * Returns the effective KeySignature at a given measure index, accounting for mid-song modulations (`measure.keyChange`).
 */
export function effectiveKeyAtMeasure(
  score: { key: KeySignature; measures: Measure[] },
  measureIndex: number,
): KeySignature {
  let active = score.key;
  const limit = Math.min(measureIndex, score.measures.length - 1);
  for (let i = 0; i <= limit; i++) {
    const kc = score.measures[i]?.keyChange;
    if (kc) active = kc;
  }
  return active;
}

/**
 * Computes which accidental symbol (♯, ♭, ♮, or null) should be displayed for each entry in a measure.
 * Honors key signature, in-measure accidental persistence per step, and tied continuation across barline.
 */
export function computeDisplayedAccidentals(
  entries: Entry[],
  fifths: number,
  carriedTiePitch?: Pitch | null,
): (Accidental | null)[] {
  const activeByStep = new Map<number, Accidental>();
  const result: (Accidental | null)[] = [];

  for (let i = 0; i < entries.length; i++) {
    const pitch = entries[i].pitch;
    if (!pitch) {
      result.push(null);
      continue;
    }

    // If first note is tied across the barline with the same pitch, suppress redundant accidental
    if (i === 0 && carriedTiePitch && samePitch(pitch, carriedTiePitch)) {
      result.push(null);
      continue;
    }

    const expected = activeByStep.has(pitch.step)
      ? activeByStep.get(pitch.step)!
      : defaultAlterForStep(pitch.step, fifths);

    if (pitch.alter === expected) {
      result.push(null);
    } else {
      result.push(pitch.alter);
      activeByStep.set(pitch.step, pitch.alter);
    }
  }

  return result;
}

/** Returns the previous sounding entry before (measureIndex, entryIndex), if any. */
export function findPreviousNotePosition(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): { measureIndex: number; entryIndex: number; entry: Entry } | null {
  for (let m = measureIndex; m >= 0; m--) {
    const entries = measures[m]?.entries ?? [];
    const start = m === measureIndex ? entryIndex - 1 : entries.length - 1;
    for (let e = start; e >= 0; e--) {
      if (entries[e].pitch !== null) {
        return { measureIndex: m, entryIndex: e, entry: entries[e] };
      }
    }
  }
  return null;
}

/** Returns the next sounding entry after (measureIndex, entryIndex), if any. */
export function findNextNotePosition(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): { measureIndex: number; entryIndex: number; entry: Entry } | null {
  for (let m = measureIndex; m < measures.length; m++) {
    const entries = measures[m]?.entries ?? [];
    const start = m === measureIndex ? entryIndex + 1 : 0;
    for (let e = start; e < entries.length; e++) {
      if (entries[e].pitch !== null) {
        return { measureIndex: m, entryIndex: e, entry: entries[e] };
      }
    }
  }
  return null;
}

/** True when this note is the tied continuation of the immediately preceding note of the same pitch. */
export function isTiedContinuation(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): boolean {
  const current = measures[measureIndex]?.entries[entryIndex];
  if (!current?.pitch) return false;

  // Check immediate previous entry (within same measure or last entry of previous measure)
  let prev: Entry | undefined;
  if (entryIndex > 0) {
    prev = measures[measureIndex].entries[entryIndex - 1];
  } else if (measureIndex > 0) {
    const prevEntries = measures[measureIndex - 1].entries;
    prev = prevEntries[prevEntries.length - 1];
  }

  return Boolean(prev?.tieToNext && prev.pitch && samePitch(prev.pitch, current.pitch));
}

/** Returns the carried tie pitch entering `measureIndex` from the end of `measureIndex - 1`, if any. */
export function getCarriedTiePitch(measures: Measure[], measureIndex: number): Pitch | null {
  if (measureIndex <= 0) return null;
  const prevEntries = measures[measureIndex - 1]?.entries ?? [];
  const last = prevEntries[prevEntries.length - 1];
  const first = measures[measureIndex]?.entries[0];
  if (last?.tieToNext && last.pitch && first?.pitch && samePitch(last.pitch, first.pitch)) {
    return last.pitch;
  }
  return null;
}

export type SlurSpan = {
  startMeasure: number;
  startEntry: number;
  endMeasure: number;
  endEntry: number;
};

export type MeasureSlurSegment = {
  /** Entry index in this measure where arc starts, or null when carried in from previous bar */
  startEntry: number | null;
  /** Entry index in this measure where arc ends, or null when continuing into next bar */
  endEntry: number | null;
  /** True if arc should curve above the notes; false if below */
  above: boolean;
};

/**
 * Resolves all matched slur spans across measures.
 */
export function computeSlurSpans(measures: Measure[]): SlurSpan[] {
  const spans: SlurSpan[] = [];
  let open: { startMeasure: number; startEntry: number } | null = null;

  for (let m = 0; m < measures.length; m++) {
    const entries = measures[m]?.entries ?? [];
    for (let e = 0; e < entries.length; e++) {
      const slur = entries[e].slur;
      if (slur === 'start') {
        open = { startMeasure: m, startEntry: e };
      } else if (slur === 'end' && open) {
        spans.push({
          startMeasure: open.startMeasure,
          startEntry: open.startEntry,
          endMeasure: m,
          endEntry: e,
        });
        open = null;
      }
    }
  }

  return spans;
}

/**
 * True when (measureIndex, entryIndex) is a non-initial pitched note inside a slur span
 * (a melisma continuation note that shares the first note's lyric syllable).
 */
export function isSlurContinuation(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): boolean {
  const current = measures[measureIndex]?.entries[entryIndex];
  if (!current?.pitch) return false;
  const spans = computeSlurSpans(measures);
  for (const span of spans) {
    const afterStart =
      measureIndex > span.startMeasure ||
      (measureIndex === span.startMeasure && entryIndex > span.startEntry);
    const atOrBeforeEnd =
      measureIndex < span.endMeasure ||
      (measureIndex === span.endMeasure && entryIndex <= span.endEntry);
    if (afterStart && atOrBeforeEnd) {
      return true;
    }
  }
  return false;
}

/** True when a note should inherit the preceding syllable (either tied or inside a slur melisma). */
export function isLyricContinuation(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): boolean {
  return (
    isTiedContinuation(measures, measureIndex, entryIndex) ||
    isSlurContinuation(measures, measureIndex, entryIndex)
  );
}

/**
 * Computes visual slur arc segments intersecting `measureIndex` (handles both intra-bar and cross-bar slurs).
 */
export function getMeasureSlurSegments(
  measures: Measure[],
  measureIndex: number,
): MeasureSlurSegment[] {
  const spans = computeSlurSpans(measures);
  const segments: MeasureSlurSegment[] = [];

  for (const span of spans) {
    if (measureIndex < span.startMeasure || measureIndex > span.endMeasure) continue;
    const startEntry = measureIndex === span.startMeasure ? span.startEntry : null;
    const endEntry = measureIndex === span.endMeasure ? span.endEntry : null;

    // Decide arc side based on average pitch of notes inside this measure's segment
    const entries = measures[measureIndex]?.entries ?? [];
    const fromIdx = startEntry ?? 0;
    const toIdx = endEntry ?? Math.max(0, entries.length - 1);
    let stepSum = 0;
    let count = 0;
    for (let i = fromIdx; i <= toIdx; i++) {
      if (entries[i]?.pitch) {
        stepSum += entries[i].pitch!.step;
        count++;
      }
    }
    const avgStep = count > 0 ? stepSum / count : 6;
    // Place slur opposite stems: if stems mostly go up (avgStep < 6), put slur below or cleanly above
    const above = avgStep >= 6;
    segments.push({ startEntry, endEntry, above });
  }

  return segments;
}

/**
 * Finds the next lyric-eligible note position (skips rests, tied continuations, and slur melisma continuations).
 */
export function findNextLyricPosition(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): { measureIndex: number; entryIndex: number } | null {
  for (let m = measureIndex; m < measures.length; m++) {
    const entries = measures[m]?.entries ?? [];
    const start = m === measureIndex ? entryIndex + 1 : 0;
    for (let e = start; e < entries.length; e++) {
      if (entries[e].pitch !== null && !isLyricContinuation(measures, m, e)) {
        return { measureIndex: m, entryIndex: e };
      }
    }
  }
  return null;
}

/**
 * Returns whether the given note has an extender line (`___`) in the specified verse
 * (i.e. it starts a slur or tie chain that covers one or more following notes).
 */
export function getMelismaEndIndexInMeasure(
  measures: Measure[],
  measureIndex: number,
  entryIndex: number,
): { endEntryInMeasure: number | null; continuesPastBar: boolean } {
  const entries = measures[measureIndex]?.entries ?? [];
  if (!entries[entryIndex]?.pitch) {
    return { endEntryInMeasure: null, continuesPastBar: false };
  }

  let lastCont = -1;
  let continuesPastBar = false;
  for (let e = entryIndex + 1; e < entries.length; e++) {
    if (entries[e].pitch === null) break;
    if (isLyricContinuation(measures, measureIndex, e)) {
      lastCont = e;
    } else {
      break;
    }
  }

  // Check if melisma continues across the barline into the next measure
  if (
    (lastCont === entries.length - 1 || entryIndex === entries.length - 1) &&
    measureIndex + 1 < measures.length &&
    measures[measureIndex + 1].entries.length > 0 &&
    isLyricContinuation(measures, measureIndex + 1, 0)
  ) {
    continuesPastBar = true;
  }

  return {
    endEntryInMeasure: lastCont >= 0 ? lastCont : null,
    continuesPastBar,
  };
}

export function scoreOutOfRangeStats(measures: Measure[]): {
  lowCount: number;
  highCount: number;
  minStep: number | null;
  maxStep: number | null;
} {
  let lowCount = 0;
  let highCount = 0;
  let minStep: number | null = null;
  let maxStep: number | null = null;

  for (const measure of measures) {
    for (const entry of measure.entries) {
      if (!entry.pitch) continue;
      const step = entry.pitch.step;
      if (minStep === null || step < minStep) minStep = step;
      if (maxStep === null || step > maxStep) maxStep = step;
      if (step < INPUT_LOWEST_STEP) lowCount++;
      if (step > INPUT_HIGHEST_STEP) highCount++;
    }
  }
  return { lowCount, highCount, minStep, maxStep };
}
