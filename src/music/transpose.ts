import {
  keyTonic,
  LETTERS,
  LETTER_SEMITONES,
  MAX_RENDER_STEP,
  midiToPitch,
  MIN_RENDER_STEP,
  mod,
  naturalMidiForStep,
  pitchToMidi,
  preferredFifthsForPitchClass,
  scoreOutOfRangeStats,
} from './theory';
import type { Accidental, KeySignature, Pitch, Score } from './types';

const SHARP_PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_PC_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export type TransposeResult = {
  score: Score;
  semitones: number;
  notesChanged: number;
  chordsChanged: number;
  outOfRangeLow: number;
  outOfRangeHigh: number;
};

function noteNameToPitchClass(letter: string, acc: string): number | null {
  const idx = LETTERS.indexOf(letter.toUpperCase() as (typeof LETTERS)[number]);
  if (idx === -1) return null;
  const alter = acc === '#' || acc === '♯' ? 1 : acc === 'b' || acc === '♭' ? -1 : 0;
  return mod(LETTER_SEMITONES[idx] + alter, 12);
}

function pitchClassToChordRoot(pc: number, preferFlats: boolean): string {
  const idx = mod(pc, 12);
  return preferFlats ? FLAT_PC_NAMES[idx] : SHARP_PC_NAMES[idx];
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-',
};

/**
 * Normalizes a user-typed or scanned chord symbol into clean international format,
 * e.g. "g/b" -> "G/B", "A m⁹ / G" -> "Am9/G", "E♭ sus⁴" -> "Ebsus4", "F♯°⁷" -> "F#dim7".
 */
export function normalizeChordSymbol(raw: string): string | undefined {
  let cleaned = raw
    .trim()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, ch => SUPERSCRIPT_MAP[ch] ?? ch)
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/[°º]/g, 'dim')
    .replace(/ø/g, 'm7b5')
    .replace(/[Δ△]/g, 'maj7')
    .replace(/\s+/g, '');
  if (!cleaned) return undefined;
  // Normalize common uppercase/lowercase quality variants
  cleaned = cleaned.replace(/^([A-Ga-g][#b]?)MIN/i, '$1m');
  const match = /^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g])([#b]?))?$/.exec(cleaned);
  if (!match) return cleaned;
  const [, rootLetter, rootAcc, quality, bassLetter, bassAcc] = match;
  const root = `${rootLetter.toUpperCase()}${rootAcc}`;
  const bass = bassLetter ? `/${bassLetter.toUpperCase()}${bassAcc ?? ''}` : '';
  return `${root}${quality}${bass}`;
}

/**
 * Transposes an international chord symbol (including slash bass, e.g. "G/B", "Dm7", "F#m/C#") by semitones.
 */
export function transposeChordSymbol(chord: string, semitones: number, preferFlats: boolean): string {
  const normalized = normalizeChordSymbol(chord);
  if (!normalized || semitones === 0) return normalized ?? chord;

  const match = /^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(normalized);
  if (!match) return normalized;

  const [, rootLetter, rootAcc, quality, bassLetter, bassAcc] = match;
  const rootPc = noteNameToPitchClass(rootLetter, rootAcc);
  if (rootPc === null) return normalized;

  const nextRoot = pitchClassToChordRoot(rootPc + semitones, preferFlats);
  let nextBass = '';
  if (bassLetter) {
    const bassPc = noteNameToPitchClass(bassLetter, bassAcc ?? '');
    if (bassPc !== null) {
      nextBass = `/${pitchClassToChordRoot(bassPc + semitones, preferFlats)}`;
    }
  }
  return `${nextRoot}${quality}${nextBass}`;
}

function computeDiatonicDelta(oldKey: KeySignature, newKey: KeySignature, semitones: number): number {
  const oldTonic = keyTonic(oldKey);
  const newTonic = keyTonic(newKey);
  const oldMidi = pitchToMidi({ step: oldTonic.letter, alter: oldTonic.alter });
  const targetMidi = oldMidi + semitones;

  // Search nearest octave where newTonic matches targetMidi
  for (let oct = -2; oct <= 2; oct++) {
    const candidateStep = newTonic.letter + oct * 7;
    if (pitchToMidi({ step: candidateStep, alter: newTonic.alter }) === targetMidi) {
      return candidateStep - oldTonic.letter;
    }
  }
  // Fallback (should not happen for valid keys)
  return Math.round((semitones * 7) / 12);
}

function clampPitchToRenderable(pitch: Pitch, preferFlats: boolean): Pitch {
  if (pitch.step >= MIN_RENDER_STEP && pitch.step <= MAX_RENDER_STEP) {
    return pitch;
  }
  let midi = pitchToMidi(pitch);
  const minMidi = naturalMidiForStep(MIN_RENDER_STEP);
  const maxMidi = naturalMidiForStep(MAX_RENDER_STEP);
  while (midi < minMidi) midi += 12;
  while (midi > maxMidi) midi -= 12;
  return midiToPitch(midi, preferFlats);
}

function transposeKeySignature(key: KeySignature, semitones: number): KeySignature {
  const oldTonic = keyTonic(key);
  const nextPc = mod(oldTonic.pc + semitones, 12);
  return {
    fifths: preferredFifthsForPitchClass(nextPc, key.mode),
    mode: key.mode,
  };
}

/**
 * Transposes an entire score (key signature, any mid-song keyChanges, all pitches with proper spelling,
 * and all chord symbols) by a number of semitones. Lyrics, rhythms, ties, slurs, and symbols are preserved intact.
 */
export function transposeScore(score: Score, semitones: number, targetKeyOverride?: KeySignature): TransposeResult {
  if (semitones === 0 && !targetKeyOverride) {
    const stats = scoreOutOfRangeStats(score.measures);
    return {
      score,
      semitones: 0,
      notesChanged: 0,
      chordsChanged: 0,
      outOfRangeLow: stats.lowCount,
      outOfRangeHigh: stats.highCount,
    };
  }

  const nextKey: KeySignature = targetKeyOverride ?? transposeKeySignature(score.key, semitones);

  let activeOldKey = score.key;
  let activeNewKey = nextKey;
  let activePreferFlats = activeNewKey.fifths < 0;
  let activeDStep = computeDiatonicDelta(activeOldKey, activeNewKey, semitones);

  let notesChanged = 0;
  let chordsChanged = 0;

  const measures = score.measures.map(measure => {
    let nextKeyChange = measure.keyChange;
    if (measure.keyChange) {
      activeOldKey = measure.keyChange;
      nextKeyChange = transposeKeySignature(measure.keyChange, semitones);
      activeNewKey = nextKeyChange;
      activePreferFlats = activeNewKey.fifths < 0;
      activeDStep = computeDiatonicDelta(activeOldKey, activeNewKey, semitones);
    }

    const entries = measure.entries.map(entry => {
      let nextPitch = entry.pitch;
      if (entry.pitch) {
        const targetMidi = pitchToMidi(entry.pitch) + semitones;
        const candidateStep = entry.pitch.step + activeDStep;
        const neededAlter = targetMidi - naturalMidiForStep(candidateStep);

        if (neededAlter === -1 || neededAlter === 0 || neededAlter === 1) {
          nextPitch = { step: candidateStep, alter: neededAlter as Accidental };
        } else {
          // Respell chromatic tones that would otherwise require a double accidental
          nextPitch = midiToPitch(targetMidi, activePreferFlats);
        }
        nextPitch = clampPitchToRenderable(nextPitch, activePreferFlats);
        notesChanged++;
      }

      let nextChord = entry.chord;
      if (entry.chord) {
        nextChord = transposeChordSymbol(entry.chord, semitones, activePreferFlats);
        chordsChanged++;
      }

      return {
        ...entry,
        pitch: nextPitch,
        chord: nextChord,
      };
    });

    return {
      ...measure,
      ...(nextKeyChange ? { keyChange: nextKeyChange } : {}),
      entries,
    };
  });

  const stats = scoreOutOfRangeStats(measures);
  return {
    score: {
      ...score,
      key: nextKey,
      measures,
      updatedAt: Date.now(),
    },
    semitones,
    notesChanged,
    chordsChanged,
    outOfRangeLow: stats.lowCount,
    outOfRangeHigh: stats.highCount,
  };
}

/**
 * Transposes the score to a specific target key using the shortest semitone distance (-6..+6).
 */
export function transposeScoreToKey(score: Score, targetKey: KeySignature): TransposeResult {
  const oldTonic = keyTonic(score.key);
  const newTonic = keyTonic(targetKey);
  let diff = mod(newTonic.pc - oldTonic.pc, 12);
  if (diff > 6) diff -= 12;
  return transposeScore(score, diff, targetKey);
}

/**
 * Shifts every note in the score by +/-1 octave (+/-7 diatonic steps) while keeping key, chords, and lyrics unchanged.
 */
export function shiftScoreOctave(score: Score, direction: -1 | 1): TransposeResult {
  const stepDelta = direction * 7;
  const preferFlats = score.key.fifths < 0;
  let notesChanged = 0;

  const measures = score.measures.map(measure => ({
    ...measure,
    entries: measure.entries.map(entry => {
      if (!entry.pitch) return entry;
      notesChanged++;
      const shifted: Pitch = clampPitchToRenderable(
        { step: entry.pitch.step + stepDelta, alter: entry.pitch.alter },
        preferFlats,
      );
      return { ...entry, pitch: shifted };
    }),
  }));

  const stats = scoreOutOfRangeStats(measures);
  return {
    score: {
      ...score,
      measures,
      updatedAt: Date.now(),
    },
    semitones: direction * 12,
    notesChanged,
    chordsChanged: 0,
    outOfRangeLow: stats.lowCount,
    outOfRangeHigh: stats.highCount,
  };
}

/**
 * Changes only the key signature metadata without shifting existing notes or chords.
 */
export function changeKeyOnly(score: Score, newKey: KeySignature): Score {
  return {
    ...score,
    key: newKey,
    updatedAt: Date.now(),
  };
}
