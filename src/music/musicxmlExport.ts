import {
  entryTicks,
  isTiedContinuation,
  LETTERS,
  meterParts,
  stepToLetterOctave,
} from './theory';
import { normalizeChordSymbol } from './transpose';
import type { BaseDuration, Score } from './types';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function durationTypeXml(duration: BaseDuration): string {
  switch (duration) {
    case 16: return 'whole';
    case 8: return 'half';
    case 4: return 'quarter';
    case 2: return 'eighth';
    case 1: return '16th';
  }
}

function chordKindXml(quality: string): string {
  switch (quality) {
    case '': return 'major';
    case 'm': return 'minor';
    case '7': return 'dominant';
    case 'maj7': return 'major-seventh';
    case 'm7': return 'minor-seventh';
    case 'dim': return 'diminished';
    case 'dim7': return 'diminished-seventh';
    case 'aug': return 'augmented';
    case 'sus4': return 'suspended-fourth';
    case 'sus2': return 'suspended-second';
    case '6': return 'major-sixth';
    case 'm6': return 'minor-sixth';
    default: return 'major';
  }
}

function buildHarmonyXml(rawChord: string): string {
  const normalized = normalizeChordSymbol(rawChord);
  if (!normalized) return '';
  const match = /^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(normalized);
  if (!match) return '';

  const [, rootStep, rootAcc, quality, bassStep, bassAcc] = match;
  const rootAlter = rootAcc === '#' ? 1 : rootAcc === 'b' ? -1 : 0;
  const kind = chordKindXml(quality);

  const lines: string[] = [];
  lines.push('      <harmony>');
  lines.push('        <root>');
  lines.push(`          <root-step>${rootStep}</root-step>`);
  if (rootAlter !== 0) lines.push(`          <root-alter>${rootAlter}</root-alter>`);
  lines.push('        </root>');
  lines.push(`        <kind>${kind}</kind>`);
  if (bassStep) {
    const bassAlter = bassAcc === '#' ? 1 : bassAcc === 'b' ? -1 : 0;
    lines.push('        <bass>');
    lines.push(`          <bass-step>${bassStep}</bass-step>`);
    if (bassAlter !== 0) lines.push(`          <bass-alter>${bassAlter}</bass-alter>`);
    lines.push('        </bass>');
  }
  lines.push('      </harmony>');
  return lines.join('\n');
}

/**
 * Exports a score into standard MusicXML 4.0 (score-partwise) compatible with MuseScore,
 * Finale, Sibelius, and round-trip import back into HymnSheet.
 */
export function exportScoreToMusicXml(score: Score): string {
  const { top: beats, bottom: beatType } = meterParts(score.meter);
  const title = score.title.trim() || 'Bản nhạc mới';
  const composer = score.composer?.trim();
  const tempo = score.tempo?.trim();

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    '  <work>',
    `    <work-title>${escapeXml(title)}</work-title>`,
    '  </work>',
  ];

  if (composer) {
    lines.push('  <identification>');
    lines.push(`    <creator type="composer">${escapeXml(composer)}</creator>`);
    lines.push('    <encoding><software>HymnSheet</software></encoding>');
    lines.push('  </identification>');
  }

  lines.push('  <part-list>');
  lines.push('    <score-part id="P1">');
  lines.push('      <part-name>Giai điệu</part-name>');
  lines.push('    </score-part>');
  lines.push('  </part-list>');
  lines.push('  <part id="P1">');

  for (let mIdx = 0; mIdx < score.measures.length; mIdx++) {
    const measure = score.measures[mIdx];
    const isPickup = Boolean(score.pickup && mIdx === 0);
    const numAttr = isPickup ? '0' : String(score.pickup ? mIdx : mIdx + 1);
    const implicitAttr = isPickup ? ' implicit="yes"' : '';
    lines.push(`    <measure number="${numAttr}"${implicitAttr}>`);

    if (mIdx === 0) {
      lines.push('      <attributes>');
      lines.push('        <divisions>4</divisions>');
      lines.push('        <key>');
      lines.push(`          <fifths>${score.key.fifths}</fifths>`);
      lines.push(`          <mode>${score.key.mode}</mode>`);
      lines.push('        </key>');
      lines.push('        <time>');
      lines.push(`          <beats>${beats}</beats>`);
      lines.push(`          <beat-type>${beatType}</beat-type>`);
      lines.push('        </time>');
      lines.push('        <clef>');
      lines.push('          <sign>G</sign>');
      lines.push('          <line>2</line>');
      lines.push('        </clef>');
      lines.push('      </attributes>');

      if (tempo) {
        lines.push('      <direction placement="above">');
        lines.push(`        <direction-type><words>${escapeXml(tempo)}</words></direction-type>`);
        lines.push('      </direction>');
      }
    }

    if (measure.section?.trim()) {
      lines.push('      <direction placement="above">');
      lines.push(
        `        <direction-type><rehearsal>${escapeXml(measure.section.trim())}</rehearsal></direction-type>`,
      );
      lines.push('      </direction>');
    }

    for (let eIdx = 0; eIdx < measure.entries.length; eIdx++) {
      const entry = measure.entries[eIdx];
      if (entry.chord) {
        const harmonyXml = buildHarmonyXml(entry.chord);
        if (harmonyXml) lines.push(harmonyXml);
      }

      const tiedStop = isTiedContinuation(score.measures, mIdx, eIdx);
      const tiedStart = Boolean(entry.tieToNext && entry.pitch !== null);
      const ticks = entryTicks(entry);

      lines.push('      <note>');
      if (entry.pitch === null) {
        lines.push('        <rest/>');
      } else {
        const { letter, octave } = stepToLetterOctave(entry.pitch.step);
        lines.push('        <pitch>');
        lines.push(`          <step>${LETTERS[letter]}</step>`);
        if (entry.pitch.alter !== 0) {
          lines.push(`          <alter>${entry.pitch.alter}</alter>`);
        }
        lines.push(`          <octave>${octave}</octave>`);
        lines.push('        </pitch>');
      }

      lines.push(`        <duration>${ticks}</duration>`);
      if (tiedStop) lines.push('        <tie type="stop"/>');
      if (tiedStart) lines.push('        <tie type="start"/>');
      lines.push('        <voice>1</voice>');
      lines.push(`        <type>${durationTypeXml(entry.duration)}</type>`);
      if (entry.dotted) lines.push('        <dot/>');

      if (tiedStop || tiedStart) {
        lines.push('        <notations>');
        if (tiedStop) lines.push('          <tied type="stop"/>');
        if (tiedStart) lines.push('          <tied type="start"/>');
        lines.push('        </notations>');
      }

      if (entry.pitch !== null && entry.lyrics && entry.lyrics.length > 0) {
        for (let vIdx = 0; vIdx < entry.lyrics.length; vIdx++) {
          const rawSyllable = entry.lyrics[vIdx]?.trim();
          if (!rawSyllable) continue;
          const isHyphen = rawSyllable.endsWith('-') && rawSyllable.length > 1;
          const text = isHyphen ? rawSyllable.slice(0, -1) : rawSyllable;
          lines.push(`        <lyric number="${vIdx + 1}">`);
          lines.push(`          <syllabic>${isHyphen ? 'begin' : 'single'}</syllabic>`);
          lines.push(`          <text>${escapeXml(text)}</text>`);
          lines.push('        </lyric>');
        }
      }

      lines.push('      </note>');
    }

    if (mIdx === score.measures.length - 1) {
      lines.push('      <barline location="right">');
      lines.push('        <bar-style>light-heavy</bar-style>');
      lines.push('      </barline>');
    }

    lines.push('    </measure>');
  }

  lines.push('  </part>');
  lines.push('</score-partwise>');
  return lines.join('\n');
}
