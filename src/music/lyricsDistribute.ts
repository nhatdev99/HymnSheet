import type { Score } from './types';

/**
 * Splits a Vietnamese lyric paragraph into syllables/words cleanly.
 * Supports spaces, newlines, and optional hyphens (`-`).
 */
export function tokenizeLyricsText(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/[\s\n]+/)
    .flatMap(word => {
      const trimmed = word.trim();
      if (!trimmed) return [];
      // Allow hyphen-separated syllables like "A-lê-lui-a" while preserving trailing hyphen
      if (trimmed.includes('-') && trimmed.length > 1) {
        const parts = trimmed.split('-').filter(Boolean);
        return parts.map((p, idx) => (idx < parts.length - 1 ? `${p}-` : p));
      }
      return [trimmed];
    });
}

/**
 * Distributes pasted Vietnamese lyrics across pitched notes starting at
 * `(startMeasureIndex, startEntryIndex)` on the given verse, skipping rests
 * and tied continuation notes automatically.
 */
export function distributeLyricsToScore(
  score: Score,
  verseIndex: number,
  text: string,
  startMeasureIndex = 0,
  startEntryIndex = 0,
): { score: Score; placedCount: number } {
  const tokens = tokenizeLyricsText(text);
  if (tokens.length === 0) return { score, placedCount: 0 };

  let tokIdx = 0;
  let prevWasTied = false;
  const nextVerseCount = Math.max(score.verseCount, verseIndex + 1);

  const nextMeasures = score.measures.map((measure, mIdx) => {
    const nextEntries = measure.entries.map((entry, eIdx) => {
      const isContinuation = prevWasTied && entry.pitch !== null;
      prevWasTied = Boolean(entry.tieToNext && entry.pitch !== null);

      const beforeStart =
        mIdx < startMeasureIndex || (mIdx === startMeasureIndex && eIdx < startEntryIndex);
      if (beforeStart || entry.pitch === null || isContinuation || tokIdx >= tokens.length) {
        return entry;
      }

      const nextLyrics = [...(entry.lyrics ?? [])];
      while (nextLyrics.length <= verseIndex) nextLyrics.push('');
      nextLyrics[verseIndex] = tokens[tokIdx++];
      return { ...entry, lyrics: nextLyrics };
    });

    return { ...measure, entries: nextEntries };
  });

  if (tokIdx === 0) return { score, placedCount: 0 };

  return {
    score: {
      ...score,
      verseCount: nextVerseCount,
      measures: nextMeasures,
      updatedAt: Date.now(),
    },
    placedCount: tokIdx,
  };
}
