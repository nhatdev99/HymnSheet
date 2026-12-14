import {
  canDotDuration,
  entryTicks,
  LETTERS,
  MAX_RENDER_STEP,
  MAX_VERSES,
  meterTicks,
  MIN_RENDER_STEP,
} from './theory';
import { normalizeChordSymbol } from './transpose';
import type {
  Accidental,
  BaseDuration,
  Entry,
  KeySignature,
  Measure,
  Meter,
  Pitch,
  ScanResult,
  Score,
} from './types';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function getTagText(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = re.exec(xml);
  return m ? decodeXmlEntities(m[1].trim()) : null;
}

function matchAllBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[0]);
  }
  return out;
}

function quantizeDurationTicks(rawSixteenths: number): { duration: BaseDuration; dotted?: boolean } {
  const table: readonly { ticks: number; duration: BaseDuration; dotted?: boolean }[] = [
    { ticks: 16, duration: 16 },
    { ticks: 12, duration: 8, dotted: true },
    { ticks: 8, duration: 8 },
    { ticks: 6, duration: 4, dotted: true },
    { ticks: 4, duration: 4 },
    { ticks: 3, duration: 2, dotted: true },
    { ticks: 2, duration: 2 },
    { ticks: 1, duration: 1 },
  ];
  let best = table[4];
  let bestDiff = Infinity;
  for (const item of table) {
    const diff = Math.abs(item.ticks - rawSixteenths);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = item;
    }
  }
  return best.dotted ? { duration: best.duration, dotted: true } : { duration: best.duration };
}

function mapHarmonyKind(kind: string | null): string {
  switch ((kind ?? '').toLowerCase()) {
    case 'minor': return 'm';
    case 'dominant': return '7';
    case 'major-seventh': return 'maj7';
    case 'minor-seventh': return 'm7';
    case 'diminished': return 'dim';
    case 'diminished-seventh': return 'dim7';
    case 'augmented': return 'aug';
    case 'suspended-fourth': return 'sus4';
    case 'suspended-second': return 'sus2';
    case 'major-sixth': return '6';
    case 'minor-sixth': return 'm6';
    case 'major':
    case '':
    default:
      return '';
  }
}

function parseHarmonyBlock(block: string): string | undefined {
  const rootStep = getTagText(block, 'root-step');
  if (!rootStep) return undefined;
  const rootAlterNum = Number(getTagText(block, 'root-alter') ?? '0');
  const rootAcc = rootAlterNum > 0 ? '#' : rootAlterNum < 0 ? 'b' : '';
  const kind = mapHarmonyKind(getTagText(block, 'kind'));
  const bassStep = getTagText(block, 'bass-step');
  let bass = '';
  if (bassStep) {
    const bassAlterNum = Number(getTagText(block, 'bass-alter') ?? '0');
    const bassAcc = bassAlterNum > 0 ? '#' : bassAlterNum < 0 ? 'b' : '';
    bass = `/${bassStep}${bassAcc}`;
  }
  return normalizeChordSymbol(`${rootStep}${rootAcc}${kind}${bass}`);
}

function fitTicksIntoEntries(entries: Entry[], capacity: number): { entries: Entry[]; trimmed: boolean } {
  const out: Entry[] = [];
  let used = 0;
  let trimmed = false;

  for (const entry of entries) {
    const len = entryTicks(entry);
    if (used + len <= capacity) {
      out.push(entry);
      used += len;
    } else {
      const remaining = capacity - used;
      if (remaining >= 1) {
        const quantized = quantizeDurationTicks(remaining);
        if (entryTicks(quantized) <= remaining) {
          out.push({
            ...entry,
            duration: quantized.duration,
            dotted: quantized.dotted && canDotDuration(quantized.duration) ? true : undefined,
          });
          used += entryTicks(quantized);
        }
      }
      trimmed = true;
    }
  }
  return { entries: out, trimmed };
}

/**
 * Parses an uncompressed MusicXML (.xml / .musicxml) document offline into a HymnSheet Score v2.
 * Extracts melody (voice 1 / staff 1), key, meter, dotted notes, ties, up to 4 lyric verses, and chord symbols.
 */
export function parseMusicXmlToScore(xmlText: string, fallbackTitle = 'Bản nhạc nhập từ tệp .xml'): ScanResult {
  const warnings: string[] = [];
  const trimmedXml = xmlText.trim();
  if (!trimmedXml.includes('<score-partwise') && !trimmedXml.includes('<measure')) {
    throw new Error('Tệp .xml không đúng định dạng bản nhạc.');
  }

  const title =
    getTagText(trimmedXml, 'movement-title') ||
    getTagText(trimmedXml, 'work-title') ||
    fallbackTitle;
  const composer = getTagText(trimmedXml, 'creator') || undefined;

  const parts = matchAllBlocks(trimmedXml, 'part');
  if (parts.length === 0) {
    throw new Error('Không tìm thấy phần nhạc nào trong tệp .xml.');
  }
  if (parts.length > 1) {
    warnings.push(`Tệp gốc có ${parts.length} bè/nhạc cụ, đã trích xuất bè giai điệu đầu tiên.`);
  }

  const rawMeasures = matchAllBlocks(parts[0], 'measure');
  if (rawMeasures.length === 0) {
    throw new Error('Không tìm thấy ô nhịp nào trong tệp .xml.');
  }

  let divisions = 1;
  let meter: Meter = '4/4';
  let key: KeySignature = { fifths: 0, mode: 'major' };
  let detectedPickup = false;
  let maxVerseSeen = 1;
  let multiVoiceWarned = false;
  let outOfRangeWarned = false;
  const measures: Measure[] = [];

  for (let mIdx = 0; mIdx < rawMeasures.length; mIdx++) {
    const mXml = rawMeasures[mIdx];

    // Check pickup attribute implicit="yes" or measure number="0"
    if (mIdx === 0 && (/implicit\s*=\s*["']yes["']/i.test(mXml) || /number\s*=\s*["']0["']/i.test(mXml))) {
      detectedPickup = true;
    }

    // Parse attributes (divisions, key, time)
    const attrs = matchAllBlocks(mXml, 'attributes');
    for (const attr of attrs) {
      const divStr = getTagText(attr, 'divisions');
      if (divStr && Number(divStr) > 0) divisions = Number(divStr);

      const fifthsStr = getTagText(attr, 'fifths');
      if (fifthsStr !== null && mIdx === 0) {
        const fifths = Math.max(-7, Math.min(7, Math.trunc(Number(fifthsStr))));
        const modeStr = (getTagText(attr, 'mode') ?? 'major').toLowerCase();
        key = { fifths, mode: modeStr === 'minor' ? 'minor' : 'major' };
      }

      const beats = getTagText(attr, 'beats');
      const beatType = getTagText(attr, 'beat-type');
      if (beats && beatType && mIdx === 0) {
        const candidate = `${beats}/${beatType}`;
        if (candidate === '2/4' || candidate === '3/4' || candidate === '4/4' || candidate === '6/8') {
          meter = candidate;
        } else {
          warnings.push(`Số chỉ nhịp ${candidate} chưa hỗ trợ trực tiếp, đã quy đổi sang 4/4.`);
        }
      }
    }

    // Optional section label from <rehearsal>
    const section = getTagText(mXml, 'rehearsal') ?? undefined;

    // Walk sequential tokens (<harmony> and <note>) in document order so harmonies bind to the following note
    const tokenRe = /<(harmony|note)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi;
    let pendingChord: string | undefined;
    const rawEntries: Entry[] = [];
    let match: RegExpExecArray | null;

    while ((match = tokenRe.exec(mXml)) !== null) {
      const tag = match[1].toLowerCase();
      const block = match[0];

      if (tag === 'harmony') {
        pendingChord = parseHarmonyBlock(block);
        continue;
      }

      // Skip secondary chord notes (<chord/>) and secondary voices/staves
      if (/<chord\s*\/>/i.test(block)) {
        if (!multiVoiceWarned) {
          multiVoiceWarned = true;
          warnings.push('Phát hiện nhiều nốt chồng bè trong cùng khuông, đã giữ nốt giai điệu chính.');
        }
        continue;
      }
      const staffNum = getTagText(block, 'staff');
      if (staffNum && staffNum !== '1') {
        if (!multiVoiceWarned) {
          multiVoiceWarned = true;
          warnings.push('Bản nhạc có nhiều khuông (như đàn hai tay), đã trích xuất khuông khóa Sol.');
        }
        continue;
      }
      const voiceNum = getTagText(block, 'voice');
      if (voiceNum && voiceNum !== '1') {
        if (!multiVoiceWarned) {
          multiVoiceWarned = true;
          warnings.push('Phát hiện nhiều bè trong cùng một khuông, đã giữ bè giai điệu chính.');
        }
        continue;
      }
      if (/<grace\b/i.test(block)) continue;

      const isRest = /<rest\b/i.test(block);
      const durText = getTagText(block, 'duration');
      const rawSixteenths = durText ? (Number(durText) / divisions) * 4 : 4;
      const { duration, dotted } = quantizeDurationTicks(rawSixteenths);

      let pitch: Pitch | null = null;
      if (!isRest) {
        const stepChar = getTagText(block, 'step');
        const octText = getTagText(block, 'octave');
        const alterNum = Number(getTagText(block, 'alter') ?? '0');
        if (stepChar && octText !== null) {
          const letter = LETTERS.indexOf(stepChar.toUpperCase() as (typeof LETTERS)[number]);
          if (letter !== -1) {
            let step = (Number(octText) - 4) * 7 + letter;
            const alter: Accidental = alterNum > 0 ? 1 : alterNum < 0 ? -1 : 0;
            while (step < MIN_RENDER_STEP) {
              step += 7;
              outOfRangeWarned = true;
            }
            while (step > MAX_RENDER_STEP) {
              step -= 7;
              outOfRangeWarned = true;
            }
            pitch = { step, alter };
          }
        }
      }

      const tieToNext = /<tie\s+[^>]*type\s*=\s*["']start["']/i.test(block) || undefined;

      // Extract lyrics per verse number (1..4)
      const lyricBlocks = matchAllBlocks(block, 'lyric');
      let lyrics: string[] | undefined;
      if (lyricBlocks.length > 0 && pitch !== null) {
        lyrics = [];
        for (const lBlock of lyricBlocks) {
          const numMatch = /number\s*=\s*["'](\d+)["']/i.exec(lBlock);
          const verseNum = numMatch ? Math.min(MAX_VERSES, Math.max(1, Number(numMatch[1]))) : 1;
          const text = getTagText(lBlock, 'text');
          if (!text) continue;
          const syllabic = (getTagText(lBlock, 'syllabic') ?? '').toLowerCase();
          const formatted = syllabic === 'begin' || syllabic === 'middle' ? `${text}-` : text;
          while (lyrics.length < verseNum) lyrics.push('');
          lyrics[verseNum - 1] = formatted;
          if (verseNum > maxVerseSeen) maxVerseSeen = verseNum;
        }
        if (lyrics.every(s => !s)) lyrics = undefined;
      }

      const entry: Entry = {
        pitch,
        duration,
        ...(dotted ? { dotted: true } : {}),
        ...(tieToNext ? { tieToNext: true } : {}),
        ...(lyrics ? { lyrics } : {}),
        ...(pendingChord ? { chord: pendingChord } : {}),
      };
      pendingChord = undefined;
      rawEntries.push(entry);
    }

    const capacity = meterTicks(meter);
    const { entries, trimmed } = fitTicksIntoEntries(rawEntries, capacity);
    if (trimmed) {
      warnings.push(`Ô nhịp ${mIdx + 1} có tổng phách vượt nhịp ${meter}, đã tự cân chỉnh vừa khung.`);
    }

    // Auto-detect pickup bar if measure 1 has fewer ticks than full meter and there are multiple measures
    const totalTicks = entries.reduce((sum, e) => sum + entryTicks(e), 0);
    if (mIdx === 0 && rawMeasures.length > 1 && totalTicks > 0 && totalTicks < capacity) {
      detectedPickup = true;
    }

    measures.push({
      ...(section ? { section } : {}),
      entries,
    });
  }

  if (outOfRangeWarned) {
    warnings.push('Một số nốt nằm quá xa khóa Sol đã được dịch quãng tám về vùng hiển thị.');
  }

  const score: Score = {
    version: 2,
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    title,
    ...(composer ? { composer } : {}),
    meter,
    key,
    pickup: detectedPickup,
    verseCount: maxVerseSeen,
    measures: measures.length > 0 ? measures : [{ entries: [] }],
    updatedAt: Date.now(),
  };

  return { score, warnings };
}
