import { keyLabel } from './theory';
import type { Score } from './types';

/**
 * Formats a Score into a clean, readable plain-text Chord Sheet (Lyrics + inline [Chords])
 * ideal for pasting directly into Zalo / Messenger / Notes for choir members.
 */
export function exportScoreToChordSheetText(score: Score): string {
  const lines: string[] = [];
  const title = score.title.trim() || 'Bản nhạc chưa đặt tên';
  lines.push(title.toUpperCase());
  const metaParts = [
    (score.composer ?? '').trim(),
    `Giọng: ${keyLabel(score.key)}`,
    `Nhịp: ${score.meter}`,
    (score.tempo ?? '').trim(),
  ].filter(Boolean);
  lines.push(metaParts.join(' · '));
  lines.push('');

  const verseCount = Math.max(1, score.verseCount);

  for (let v = 0; v < verseCount; v++) {
    if (verseCount > 1) {
      lines.push(`--- Lời ${v + 1} ---`);
    }

    let currentLineTokens: string[] = [];
    let measuresInLine = 0;

    const flushLine = () => {
      if (currentLineTokens.length > 0) {
        lines.push(currentLineTokens.join(' ').replace(/\s+([.,!?;:])/g, '$1'));
        currentLineTokens = [];
      }
      measuresInLine = 0;
    };

    for (let mIdx = 0; mIdx < score.measures.length; mIdx++) {
      const m = score.measures[mIdx];
      if (m.section) {
        flushLine();
        lines.push(`[${m.section}]`);
      }

      for (const entry of m.entries) {
        const chordTag = entry.chord ? `[${entry.chord}]` : '';
        const syl = entry.lyrics?.[v]?.trim() ?? '';
        if (chordTag && syl) {
          currentLineTokens.push(`${chordTag}${syl}`);
        } else if (chordTag) {
          currentLineTokens.push(chordTag);
        } else if (syl) {
          currentLineTokens.push(syl);
        }
      }

      measuresInLine++;
      if (measuresInLine >= 4) {
        flushLine();
      }
    }
    flushLine();
    if (v < verseCount - 1) lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}
