import { createScore } from '../score';
import type { Score } from './types';

/**
 * Original 8-measure Vietnamese hymn sample score (100% copyright-free)
 * seeded once on first launch so new users can immediately try Playback,
 * Arpeggio, Transpose, and Performance Mode.
 */
export function createSampleHymnScore(): Score {
  return createScore({
    title: 'Khúc Ca Bình An (Mẫu)',
    composer: 'Bài mẫu HymnSheet',
    tempo: 'Êm dịu, ♩ = 80',
    meter: '4/4',
    key: { fifths: 0, mode: 'major' },
    verseCount: 2,
    measures: [
      {
        section: 'Đoạn 1',
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 4, chord: 'C', lyrics: ['Nắng', 'Tiếng'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, lyrics: ['sớm', 'hát'] },
          { pitch: { step: 5, alter: 0 }, duration: 4, chord: 'F', lyrics: ['dịu', 'vang'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, lyrics: ['êm', 'xa'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 8, chord: 'G/B', lyrics: ['trên', 'khắp'] },
          { pitch: { step: 1, alter: 0 }, duration: 8, lyrics: ['đồi', 'nơi'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4, chord: 'Am', lyrics: ['cỏ', 'niềm'] },
          { pitch: { step: 2, alter: 0 }, duration: 4, lyrics: ['xanh', 'vui'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, chord: 'Em7', lyrics: ['hòa', 'bình'] },
          { pitch: { step: 2, alter: 0 }, duration: 4, lyrics: ['theo', 'an'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 1, alter: 0 }, duration: 16, chord: 'G7', lyrics: ['gió.', 'mãi.'] },
        ],
      },
      {
        section: 'Điệp khúc',
        entries: [
          { pitch: { step: 5, alter: 0 }, duration: 4, chord: 'F', lyrics: ['Cùng', 'Nguyện'] },
          { pitch: { step: 5, alter: 0 }, duration: 4, lyrics: ['nhau', 'dâng'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, chord: 'C/E', lyrics: ['cất', 'lên'] },
          { pitch: { step: 2, alter: 0 }, duration: 4, lyrics: ['tiếng', 'khúc'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 1, alter: 0 }, duration: 8, chord: 'Dm7', lyrics: ['ca', 'nhạc'] },
          { pitch: { step: 2, alter: 0 }, duration: 4, chord: 'G7', lyrics: ['bình', 'tri'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, lyrics: ['an', 'ân'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 8, chord: 'Am7', lyrics: ['lan', 'trong'] },
          { pitch: { step: 1, alter: 0 }, duration: 8, chord: 'G7', lyrics: ['tỏa', 'đời'] },
        ],
      },
      {
        barlineEnd: 'final',
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 16, chord: 'C', lyrics: ['mãi.', 'ta.'] },
        ],
      },
    ],
  });
}

/**
 * Extracts a clean 1-line opening lyric snippet from a score for Home Screen cards.
 */
export function extractOpeningLyrics(score: Score, maxWords = 8): string {
  const words: string[] = [];
  for (const m of score.measures) {
    for (const e of m.entries) {
      const syl = e.lyrics?.[0]?.trim();
      if (!syl) continue;
      words.push(syl);
      if (words.length >= maxWords) break;
    }
    if (words.length >= maxWords) break;
  }
  if (words.length === 0) return '';
  const joined = words.join(' ').replace(/\s+([.,!?;:])/g, '$1');
  return words.length >= maxWords ? `${joined}…` : joined;
}
