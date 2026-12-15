import {
  effectiveKeyAtMeasure,
  keyTonic,
  meterParts,
  mod,
  preferredFifthsForPitchClass,
  shortKeyLabel,
} from './theory';
import { transposeChordSymbol, transposeScore } from './transpose';
import type { KeySignature, Meter, Score } from './types';

export const MAX_CAPO_FRET = 7;
export const MIN_SCROLL_SPEED = 0.5;
export const MAX_SCROLL_SPEED = 2.0;

export type CapoSuggestion = {
  fret: number;
  shapeKey: KeySignature;
  shapeLabel: string;
  label: string;
};

export type PerformanceTransformResult = {
  /** Score ready for rendering on screen (with Capo chord shapes applied if capoFret > 0) */
  displayScore: Score;
  /** True sounding score after temporary semitone transposition (without Capo chord offset) */
  soundingScore: Score;
  /** Sounding key signature */
  soundingKey: KeySignature;
  /** Guitar left-hand shape key when Capo > 0, otherwise null */
  capoShapeKey: KeySignature | null;
  semitones: number;
  capoFret: number;
};

/**
 * Guitar-friendly open-chord shape keys ranked by comfort on acoustic/classic guitar.
 * Keyed by circle-of-fifths value.
 */
const FRIENDLY_MAJOR_FIFTHS: ReadonlyMap<number, number> = new Map([
  [1, 100], // G
  [0, 98],  // C
  [2, 95],  // D
  [3, 88],  // A
  [4, 82],  // E
]);

const FRIENDLY_MINOR_FIFTHS: ReadonlyMap<number, number> = new Map([
  [1, 100], // Em
  [0, 98],  // Am
  [-1, 92], // Dm
]);

export function shiftKeySignature(key: KeySignature, semitones: number): KeySignature {
  if (semitones === 0) return key;
  const tonic = keyTonic(key);
  const nextPc = mod(tonic.pc + semitones, 12);
  return {
    fifths: preferredFifthsForPitchClass(nextPc, key.mode),
    mode: key.mode,
  };
}

/**
 * Applies temporary live transposition (`semitones`) and optional Guitar Capo (`capoFret`)
 * without mutating the original Score in the user's library.
 *
 * When `capoFret > 0`, ONLY displayed chord symbols are shifted down by `-capoFret` semitones
 * to match left-hand guitar shapes, while staff melody pitches and key signatures remain at
 * true sounding pitch for singers and keyboardists.
 */
export function applyPerformanceTransform(
  score: Score,
  semitones: number,
  capoFret: number,
): PerformanceTransformResult {
  const clampedSemitones = Math.max(-11, Math.min(11, Math.trunc(semitones)));
  const clampedCapo = Math.max(0, Math.min(MAX_CAPO_FRET, Math.trunc(capoFret)));

  const soundingScore =
    clampedSemitones === 0 ? score : transposeScore(score, clampedSemitones).score;
  const soundingKey = soundingScore.key;

  if (clampedCapo === 0) {
    return {
      displayScore: soundingScore,
      soundingScore,
      soundingKey,
      capoShapeKey: null,
      semitones: clampedSemitones,
      capoFret: 0,
    };
  }

  const capoShapeKey = shiftKeySignature(soundingKey, -clampedCapo);

  const displayScore: Score = {
    ...soundingScore,
    measures: soundingScore.measures.map((measure, mIdx) => {
      const localSoundingKey = effectiveKeyAtMeasure(soundingScore, mIdx);
      const localCapoKey = shiftKeySignature(localSoundingKey, -clampedCapo);
      const preferFlats = localCapoKey.fifths < 0;

      let changed = false;
      const entries = measure.entries.map(entry => {
        if (!entry.chord) return entry;
        const shifted = transposeChordSymbol(entry.chord, -clampedCapo, preferFlats);
        if (shifted === entry.chord) return entry;
        changed = true;
        return { ...entry, chord: shifted };
      });

      return changed ? { ...measure, entries } : measure;
    }),
  };

  return {
    displayScore,
    soundingScore,
    soundingKey,
    capoShapeKey,
    semitones: clampedSemitones,
    capoFret: clampedCapo,
  };
}

/**
 * Suggests up to 3 comfortable open-chord guitar Capo positions (frets 1..7)
 * for the given sounding key signature.
 */
export function suggestGuitarCapos(soundingKey: KeySignature): CapoSuggestion[] {
  const table =
    soundingKey.mode === 'major' ? FRIENDLY_MAJOR_FIFTHS : FRIENDLY_MINOR_FIFTHS;

  const candidates: Array<CapoSuggestion & { rank: number }> = [];

  for (let fret = 1; fret <= MAX_CAPO_FRET; fret++) {
    const shapeKey = shiftKeySignature(soundingKey, -fret);
    const baseScore = table.get(shapeKey.fifths);
    if (baseScore === undefined) continue;

    // Prefer lower frets (1..5) so guitar tone stays warm and neck space remains comfortable
    const fretPenalty = fret <= 5 ? fret * 2 : 12 + (fret - 5) * 6;
    const shapeLabel = shortKeyLabel(shapeKey);
    candidates.push({
      fret,
      shapeKey,
      shapeLabel,
      label: `Capo ${fret} (thế ${shapeLabel})`,
      rank: baseScore - fretPenalty,
    });
  }

  candidates.sort((a, b) => b.rank - a.rank || a.fret - b.fret);
  return candidates.slice(0, 3).map(({ rank: _rank, ...item }) => item);
}

/**
 * Extracts a usable BPM number (40..220) from a free-text tempo field such as
 * "♩ = 84 · Khoan thai", "120", or "Tempo 96". Returns null if none is found.
 */
export function parseTempoBpm(tempoText?: string): number | null {
  if (!tempoText) return null;
  const matches = tempoText.match(/\d{2,3}/g);
  if (!matches) return null;
  for (const raw of matches) {
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 40 && val <= 220) {
      return val;
    }
  }
  return null;
}

/**
 * Computes smooth auto-scroll velocity in pixels per second based on
 * scrollable sheet height, measure count, meter, BPM, and user speed multiplier.
 */
export function computeAutoScrollPxPerSec(options: {
  scrollableDistancePx: number;
  measureCount: number;
  meter: Meter;
  bpm: number | null;
  speedMultiplier: number;
}): number {
  const { scrollableDistancePx, measureCount, meter, bpm, speedMultiplier } = options;
  const clampedMult = Math.max(
    MIN_SCROLL_SPEED,
    Math.min(MAX_SCROLL_SPEED, speedMultiplier),
  );
  if (scrollableDistancePx <= 0 || measureCount <= 0) {
    return Math.round(22 * clampedMult);
  }

  const effectiveBpm = bpm ?? 80;
  const { top, bottom } = meterParts(meter);
  // Convert written beats per measure to quarter-note beat equivalents for duration estimate
  const quarterBeatsPerMeasure = bottom === 8 ? top * 0.5 : top;
  const totalSeconds = Math.max(
    8,
    (measureCount * quarterBeatsPerMeasure * 60) / effectiveBpm,
  );

  const rawPxPerSec = (scrollableDistancePx / totalSeconds) * clampedMult;
  return Math.max(6, Math.min(180, Math.round(rawPxPerSec * 10) / 10));
}
