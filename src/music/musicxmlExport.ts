import {
  entryTicks,
  isTiedContinuation,
  LETTERS,
  meterParts,
  stepToLetterOctave,
} from './theory';
import { normalizeChordSymbol } from './transpose';
import type { BaseDuration, NavigationMark, Score } from './types';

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
    case '9': return 'dominant-ninth';
    case 'm9': return 'minor-ninth';
    case 'add9': return 'major-ninth';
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

function buildNavigationDirectionXml(nav: NavigationMark): string {
  if (nav === 'segno') {
    return '      <direction placement="above">\n        <direction-type><segno/></direction-type>\n      </direction>';
  }
  if (nav === 'coda') {
    return '      <direction placement="above">\n        <direction-type><coda/></direction-type>\n      </direction>';
  }
  const textMap: Record<Exclude<NavigationMark, 'segno' | 'coda'>, string> = {
    fine: 'Fine',
    'dc-al-fine': 'D.C. al Fine',
    'dc-al-coda': 'D.C. al Coda',
    'ds-al-fine': 'D.S. al Fine',
    'ds-al-coda': 'D.S. al Coda',
    'to-coda': 'To Coda',
  };
  return `      <direction placement="above">\n        <direction-type><words>${escapeXml(textMap[nav])}</words></direction-type>\n      </direction>`;
}

/**
 * Exports a score into standard MusicXML 4.0 (score-partwise) compatible with MuseScore,
 * Finale, Sibelius, and round-trip import back into HymnSheet — including ties, slurs,
 * triplets, mid-song key changes, repeat barlines, volta endings, articulations,
 * fermatas, ornaments, dynamics, hairpins, and navigation marks.
 */
export function exportScoreToMusicXml(score: Score): string {
  const { top: beats, bottom: beatType } = meterParts(score.meter);
  const title = score.title.trim() || 'Bản nhạc mới';
  const composer = score.composer?.trim();
  const tempo = score.tempo?.trim();

  // Divisions = 12 per quarter note (= 3 per 16th tick) so both binary notes & triplets are exact integers!
  const DIVISIONS = 12;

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

    // Left barline (repeat-start / volta start)
    if (measure.barlineStart === 'repeat-start' || measure.ending) {
      lines.push('      <barline location="left">');
      if (measure.barlineStart === 'repeat-start') {
        lines.push('        <bar-style>heavy-light</bar-style>');
        lines.push('        <repeat direction="forward"/>');
      }
      if (measure.ending) {
        lines.push(`        <ending number="${escapeXml(measure.ending)}" type="start"/>`);
      }
      lines.push('      </barline>');
    }

    if (mIdx === 0) {
      lines.push('      <attributes>');
      lines.push(`        <divisions>${DIVISIONS}</divisions>`);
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
    } else if (measure.keyChange) {
      // Mid-song modulation
      lines.push('      <attributes>');
      lines.push('        <key>');
      lines.push(`          <fifths>${measure.keyChange.fifths}</fifths>`);
      lines.push(`          <mode>${measure.keyChange.mode}</mode>`);
      lines.push('        </key>');
      lines.push('      </attributes>');
    }

    if (measure.section?.trim()) {
      lines.push('      <direction placement="above">');
      lines.push(
        `        <direction-type><rehearsal>${escapeXml(measure.section.trim())}</rehearsal></direction-type>`,
      );
      lines.push('      </direction>');
    }

    if (measure.expression?.trim()) {
      lines.push('      <direction placement="above">');
      lines.push(
        `        <direction-type><words font-style="italic">${escapeXml(measure.expression.trim())}</words></direction-type>`,
      );
      lines.push('      </direction>');
    }

    if (measure.navigation) {
      lines.push(buildNavigationDirectionXml(measure.navigation));
    }

    for (let eIdx = 0; eIdx < measure.entries.length; eIdx++) {
      const entry = measure.entries[eIdx];

      if (entry.dynamic) {
        lines.push('      <direction placement="below">');
        lines.push(`        <direction-type><dynamics><${entry.dynamic}/></dynamics></direction-type>`);
        lines.push('      </direction>');
      }

      if (entry.hairpin) {
        const wedgeType =
          entry.hairpin === 'cresc-start'
            ? 'crescendo'
            : entry.hairpin === 'dim-start'
              ? 'diminuendo'
              : 'stop';
        lines.push('      <direction placement="below">');
        lines.push(`        <direction-type><wedge type="${wedgeType}"/></direction-type>`);
        lines.push('      </direction>');
      }

      if (entry.chord) {
        const harmonyXml = buildHarmonyXml(entry.chord);
        if (harmonyXml) lines.push(harmonyXml);
      }

      const tiedStop = isTiedContinuation(score.measures, mIdx, eIdx);
      const tiedStart = Boolean(entry.tieToNext && entry.pitch !== null);
      const durationDivs = Math.max(1, Math.round(entryTicks(entry) * (DIVISIONS / 4)));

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

      lines.push(`        <duration>${durationDivs}</duration>`);
      if (tiedStop) lines.push('        <tie type="stop"/>');
      if (tiedStart) lines.push('        <tie type="start"/>');
      lines.push('        <voice>1</voice>');
      lines.push(`        <type>${durationTypeXml(entry.duration)}</type>`);
      if (entry.dotted) lines.push('        <dot/>');

      if (entry.tuplet === 3) {
        lines.push('        <time-modification>');
        lines.push('          <actual-notes>3</actual-notes>');
        lines.push('          <normal-notes>2</normal-notes>');
        lines.push('        </time-modification>');
      }

      const hasNotations =
        tiedStop ||
        tiedStart ||
        Boolean(entry.slur) ||
        Boolean(entry.fermata) ||
        Boolean(entry.articulation) ||
        Boolean(entry.breathAfter) ||
        Boolean(entry.ornament);

      if (hasNotations) {
        lines.push('        <notations>');
        if (tiedStop) lines.push('          <tied type="stop"/>');
        if (tiedStart) lines.push('          <tied type="start"/>');
        if (entry.slur === 'start') lines.push('          <slur type="start" number="1"/>');
        if (entry.slur === 'end') lines.push('          <slur type="stop" number="1"/>');
        if (entry.fermata) lines.push('          <fermata type="upright"/>');
        if (entry.articulation || entry.breathAfter) {
          lines.push('          <articulations>');
          if (entry.articulation === 'staccato') lines.push('            <staccato/>');
          if (entry.articulation === 'accent') lines.push('            <accent/>');
          if (entry.articulation === 'tenuto') lines.push('            <tenuto/>');
          if (entry.articulation === 'marcato') lines.push('            <strong-accent/>');
          if (entry.breathAfter === 'breath') lines.push('            <breath-mark/>');
          if (entry.breathAfter === 'caesura') lines.push('            <caesura/>');
          lines.push('          </articulations>');
        }
        if (entry.ornament) {
          lines.push('          <ornaments>');
          if (entry.ornament === 'trill') lines.push('            <trill-mark/>');
          if (entry.ornament === 'mordent') lines.push('            <mordent/>');
          if (entry.ornament === 'turn') lines.push('            <turn/>');
          lines.push('          </ornaments>');
        }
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

    // Right barline
    const nextHasKeyChange = Boolean(score.measures[mIdx + 1]?.keyChange);
    const effectiveEnd =
      measure.barlineEnd ??
      (nextHasKeyChange ? 'double' : mIdx === score.measures.length - 1 ? 'final' : undefined);

    if (effectiveEnd && effectiveEnd !== 'single' || measure.ending) {
      lines.push('      <barline location="right">');
      if (effectiveEnd === 'double') {
        lines.push('        <bar-style>light-light</bar-style>');
      } else if (effectiveEnd === 'final') {
        lines.push('        <bar-style>light-heavy</bar-style>');
      } else if (effectiveEnd === 'repeat-end') {
        lines.push('        <bar-style>light-heavy</bar-style>');
        lines.push('        <repeat direction="backward"/>');
      } else if (effectiveEnd === 'repeat-both') {
        lines.push('        <bar-style>light-heavy</bar-style>');
        lines.push('        <repeat direction="backward"/>');
      }
      if (measure.ending) {
        lines.push(
          `        <ending number="${escapeXml(measure.ending)}" type="${measure.ending === '1' ? 'stop' : 'discontinue'}"/>`,
        );
      }
      lines.push('      </barline>');
    }

    lines.push('    </measure>');
  }

  lines.push('  </part>');
  lines.push('</score-partwise>');
  return lines.join('\n');
}
