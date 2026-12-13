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

export function entryTicks(entry: Pick<Entry, 'duration' | 'dotted'>): number {
  if (entry.dotted && canDotDuration(entry.duration)) {
    return (entry.duration * 3) / 2;
  }
  return entry.duration;
}

export function measureLength(entries: Entry[]): number {
  return entries.reduce((sum, entry) => sum + entryTicks(entry), 0);
}

export function fitsMeasure(entries: Entry[], meter: Meter): boolean {
  return measureLength(entries) <= meterTicks(meter);
}

export function formatBeatCount(ticks: number, meter: Meter): string {
  if (meter === '6/8') {
    const eighths = ticks / 2;
    return `${Number.isInteger(eighths) ? eighths : eighths.toFixed(1)}/6 phách (1/8)`;
  }
  const quarters = ticks / 4;
  const total = meterTicks(meter) / 4;
  const display = Number.isInteger(quarters) ? String(quarters) : quarters.toFixed(2).replace(/0$/, '');
  return `${display}/${total} phách`;
}

export function durationName(duration: BaseDuration, dotted?: boolean): string {
  const base = DURATIONS.find(item => item.ticks === duration)?.name ?? '';
  return dotted && canDotDuration(duration) ? `${base} chấm dôi` : base;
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

/**
 * Finds the next lyric-eligible note position (skips rests and tied continuation notes).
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
      if (entries[e].pitch !== null && !isTiedContinuation(measures, m, e)) {
        return { measureIndex: m, entryIndex: e };
      }
    }
  }
  return null;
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
