import { pitchLabel } from './theory';
import type { BaseDuration, Score } from './types';

function durationToFriendlyName(duration: BaseDuration): string {
  switch (duration) {
    case 16: return 'whole';
    case 8: return 'half';
    case 4: return 'quarter';
    case 2: return 'eighth';
    case 1: return 'sixteenth';
  }
}

/**
 * Exports a score to clean, human-readable JSON compatible with `parseJsonToScore`.
 */
export function exportScoreToJson(score: Score): string {
  const payload = {
    title: score.title,
    ...(score.composer?.trim() ? { composer: score.composer.trim() } : {}),
    ...(score.tempo?.trim() ? { tempo: score.tempo.trim() } : {}),
    meter: score.meter,
    key: score.key,
    pickup: Boolean(score.pickup),
    verseCount: score.verseCount,
    measures: score.measures.map(measure => ({
      ...(measure.section?.trim() ? { section: measure.section.trim() } : {}),
      ...(measure.keyChange ? { keyChange: measure.keyChange } : {}),
      ...(measure.barlineStart ? { barlineStart: measure.barlineStart } : {}),
      ...(measure.barlineEnd ? { barlineEnd: measure.barlineEnd } : {}),
      ...(measure.ending ? { ending: measure.ending } : {}),
      ...(measure.navigation ? { navigation: measure.navigation } : {}),
      ...(measure.expression?.trim() ? { expression: measure.expression.trim() } : {}),
      entries: measure.entries.map(entry => ({
        pitch: entry.pitch ? pitchLabel(entry.pitch) : 'rest',
        duration: durationToFriendlyName(entry.duration),
        ...(entry.dotted ? { dotted: true } : {}),
        ...(entry.tieToNext ? { tieToNext: true } : {}),
        ...(entry.slur ? { slur: entry.slur } : {}),
        ...(entry.tuplet ? { tuplet: entry.tuplet } : {}),
        ...(entry.articulation ? { articulation: entry.articulation } : {}),
        ...(entry.fermata ? { fermata: true } : {}),
        ...(entry.ornament ? { ornament: entry.ornament } : {}),
        ...(entry.breathAfter ? { breathAfter: entry.breathAfter } : {}),
        ...(entry.dynamic ? { dynamic: entry.dynamic } : {}),
        ...(entry.hairpin ? { hairpin: entry.hairpin } : {}),
        ...(entry.chord ? { chord: entry.chord } : {}),
        ...(entry.lyrics && entry.lyrics.some(Boolean) ? { lyrics: entry.lyrics } : {}),
      })),
    })),
  };

  return JSON.stringify(payload, null, 2);
}
