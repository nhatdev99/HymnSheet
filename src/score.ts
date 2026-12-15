import {
  canDotDuration,
  fitsMeasure,
  MAX_RENDER_STEP,
  MAX_VERSES,
  MIN_RENDER_STEP,
} from './music/theory';
import {
  ARTICULATIONS,
  BARLINE_ENDS,
  BARLINE_STARTS,
  BREATH_MARKS,
  DURATIONS,
  DYNAMIC_LEVELS,
  HAIRPIN_MARKS,
  METERS,
  NAVIGATION_MARKS,
  ORNAMENTS,
  SLUR_MARKS,
  VOLTA_ENDINGS,
} from './music/types';
import type {
  Accidental,
  Articulation,
  BarlineEnd,
  BarlineStart,
  BaseDuration,
  BreathMark,
  DynamicLevel,
  Entry,
  HairpinMark,
  KeySignature,
  Measure,
  Meter,
  NavigationMark,
  Ornament,
  Pitch,
  Score,
  SlurMark,
  VoltaEnding,
} from './music/types';

export * from './music/types';
export * from './music/theory';
export * from './music/transpose';
export * from './music/chords';
export * from './music/beaming';
export * from './music/layout';
export * from './music/performance';
export * from './music/playback';

export function createScore(overrides?: Partial<Omit<Score, 'version' | 'id'>>): Score {
  return {
    version: 2,
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    title: 'Bản nhạc mới',
    meter: '4/4',
    key: { fifths: 0, mode: 'major' },
    pickup: false,
    verseCount: 1,
    measures: [{ entries: [] }],
    updatedAt: Date.now(),
    ...overrides,
  };
}

export function duplicateScore(source: Score): Score {
  return {
    ...JSON.parse(JSON.stringify(source)),
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    title: `${source.title.trim() || 'Bản nhạc chưa đặt tên'} (Bản sao)`,
    updatedAt: Date.now(),
  };
}

/**
 * Reads persisted score library JSON from AsyncStorage.
 * Transparently migrates legacy v1 scores ({ meter: 3|4, measures: Entry[][] with numeric pitch }) to v2.
 */
export function readScores(value: string | null): Score[] {
  if (value === null) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid score library');
  }
  const migrated: Score[] = [];
  for (const item of parsed) {
    const score = coerceScore(item);
    if (!score) {
      throw new Error('Invalid score entry in library');
    }
    migrated.push(score);
  }
  return migrated;
}

export function coerceScore(value: unknown): Score | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;

  // Version 2 format
  if (raw.version === 2) {
    if (!validScoreV2(raw)) return null;
    return raw;
  }

  // Legacy version 1 migration
  if (
    typeof raw.id === 'string' &&
    typeof raw.title === 'string' &&
    (raw.meter === 3 || raw.meter === 4) &&
    Array.isArray(raw.measures) &&
    raw.measures.length > 0
  ) {
    const meter: Meter = raw.meter === 3 ? '3/4' : '4/4';
    const measures: Measure[] = [];
    for (const rawMeasure of raw.measures) {
      if (!Array.isArray(rawMeasure)) return null;
      const entries: Entry[] = [];
      for (const rawEntry of rawMeasure) {
        if (!rawEntry || typeof rawEntry !== 'object') return null;
        const { pitch, duration } = rawEntry as { pitch?: unknown; duration?: unknown };
        if (!isValidBaseDuration(duration)) return null;
        let nextPitch: Pitch | null = null;
        if (pitch !== null) {
          if (typeof pitch !== 'number' || !Number.isInteger(pitch) || pitch < MIN_RENDER_STEP || pitch > MAX_RENDER_STEP) {
            return null;
          }
          nextPitch = { step: pitch, alter: 0 };
        }
        entries.push({ pitch: nextPitch, duration });
      }
      if (!fitsMeasure(entries, meter)) return null;
      measures.push({ entries });
    }
    return {
      version: 2,
      id: raw.id,
      title: raw.title,
      meter,
      key: { fifths: 0, mode: 'major' },
      pickup: false,
      verseCount: 1,
      measures,
      updatedAt: Date.now(),
    };
  }

  return null;
}

function isValidBaseDuration(value: unknown): value is BaseDuration {
  return DURATIONS.some(item => item.ticks === value);
}

function validPitch(value: unknown): value is Pitch {
  if (!value || typeof value !== 'object') return false;
  const { step, alter } = value as Partial<Pitch>;
  return (
    typeof step === 'number' &&
    Number.isInteger(step) &&
    step >= MIN_RENDER_STEP &&
    step <= MAX_RENDER_STEP &&
    (alter === -1 || alter === 0 || alter === 1)
  );
}

function validKeySignature(value: unknown): value is KeySignature {
  if (!value || typeof value !== 'object') return false;
  const { fifths, mode } = value as Partial<KeySignature>;
  return (
    typeof fifths === 'number' &&
    Number.isInteger(fifths) &&
    fifths >= -7 &&
    fifths <= 7 &&
    (mode === 'major' || mode === 'minor')
  );
}

function validEntry(entry: unknown): entry is Entry {
  if (!entry || typeof entry !== 'object') return false;
  const {
    pitch,
    duration,
    dotted,
    tieToNext,
    slur,
    tuplet,
    articulation,
    fermata,
    ornament,
    breathAfter,
    dynamic,
    hairpin,
    lyrics,
    chord,
  } = entry as Partial<Entry>;
  if (!isValidBaseDuration(duration)) return false;
  if (pitch !== null && !validPitch(pitch)) return false;
  if (dotted !== undefined && (typeof dotted !== 'boolean' || (dotted && !canDotDuration(duration)))) return false;
  if (tieToNext !== undefined && typeof tieToNext !== 'boolean') return false;
  if (slur !== undefined && !SLUR_MARKS.includes(slur as SlurMark)) return false;
  if (tuplet !== undefined && tuplet !== 3) return false;
  if (articulation !== undefined && !ARTICULATIONS.includes(articulation as Articulation)) return false;
  if (fermata !== undefined && typeof fermata !== 'boolean') return false;
  if (ornament !== undefined && !ORNAMENTS.includes(ornament as Ornament)) return false;
  if (breathAfter !== undefined && !BREATH_MARKS.includes(breathAfter as BreathMark)) return false;
  if (dynamic !== undefined && !DYNAMIC_LEVELS.includes(dynamic as DynamicLevel)) return false;
  if (hairpin !== undefined && !HAIRPIN_MARKS.includes(hairpin as HairpinMark)) return false;
  if (lyrics !== undefined && (!Array.isArray(lyrics) || !lyrics.every(item => typeof item === 'string'))) return false;
  if (chord !== undefined && typeof chord !== 'string') return false;
  return true;
}

function validMeasure(measure: unknown, meter: Meter): measure is Measure {
  if (!measure || typeof measure !== 'object') return false;
  const {
    section,
    keyChange,
    barlineStart,
    barlineEnd,
    ending,
    navigation,
    expression,
    entries,
  } = measure as Partial<Measure>;
  if (section !== undefined && typeof section !== 'string') return false;
  if (keyChange !== undefined && !validKeySignature(keyChange)) return false;
  if (barlineStart !== undefined && !BARLINE_STARTS.includes(barlineStart as BarlineStart)) return false;
  if (barlineEnd !== undefined && !BARLINE_ENDS.includes(barlineEnd as BarlineEnd)) return false;
  if (ending !== undefined && !VOLTA_ENDINGS.includes(ending as VoltaEnding)) return false;
  if (navigation !== undefined && !NAVIGATION_MARKS.includes(navigation as NavigationMark)) return false;
  if (expression !== undefined && typeof expression !== 'string') return false;
  return Array.isArray(entries) && entries.every(validEntry) && fitsMeasure(entries, meter);
}

function validScoreV2(value: unknown): value is Score {
  if (!value || typeof value !== 'object') return false;
  const score = value as Partial<Score>;
  return (
    score.version === 2 &&
    typeof score.id === 'string' &&
    typeof score.title === 'string' &&
    (score.composer === undefined || typeof score.composer === 'string') &&
    (score.tempo === undefined || typeof score.tempo === 'string') &&
    typeof score.meter === 'string' &&
    METERS.includes(score.meter as Meter) &&
    validKeySignature(score.key) &&
    (score.pickup === undefined || typeof score.pickup === 'boolean') &&
    typeof score.verseCount === 'number' &&
    Number.isInteger(score.verseCount) &&
    score.verseCount >= 1 &&
    score.verseCount <= MAX_VERSES &&
    Array.isArray(score.measures) &&
    score.measures.length > 0 &&
    score.measures.every(m => validMeasure(m, score.meter as Meter))
  );
}

export function cleanAccidental(value: number): Accidental {
  if (value > 0) return 1;
  if (value < 0) return -1;
  return 0;
}
