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
  ScanResult,
  Score,
  SlurMark,
  TupletType,
  VoltaEnding,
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

function typeTagToBaseDuration(typeTag: string | null): BaseDuration | null {
  switch ((typeTag ?? '').toLowerCase()) {
    case 'whole': return 16;
    case 'half': return 8;
    case 'quarter': return 4;
    case 'eighth': return 2;
    case '16th': return 1;
    default: return null;
  }
}

function mapHarmonyKind(kind: string | null): string {
  switch ((kind ?? '').toLowerCase()) {
    case 'minor': return 'm';
    case 'dominant': return '7';
    case 'dominant-ninth': return '9';
    case 'minor-ninth': return 'm9';
    case 'major-ninth': return 'add9';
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
    if (used + len <= capacity + 1e-4) {
      out.push(entry);
      used += len;
    } else {
      const remaining = capacity - used;
      if (remaining >= 1) {
        const quantized = quantizeDurationTicks(remaining);
        if (entryTicks(quantized) <= remaining + 1e-4) {
          out.push({
            ...entry,
            duration: quantized.duration,
            dotted: quantized.dotted && canDotDuration(quantized.duration) ? true : undefined,
            tuplet: undefined,
          });
          used += entryTicks(quantized);
        }
      }
      trimmed = true;
    }
  }
  return { entries: out, trimmed };
}

function parseDynamicFromDirection(block: string): DynamicLevel | undefined {
  const dynBlock = /<dynamics\b[^>]*>([\s\S]*?)<\/dynamics>/i.exec(block);
  if (!dynBlock) return undefined;
  const inner = dynBlock[1].toLowerCase();
  const order: DynamicLevel[] = ['sfz', 'pp', 'mp', 'mf', 'ff', 'p', 'f'];
  for (const level of order) {
    if (new RegExp(`<${level}\\s*\\/?>`).test(inner)) {
      return level;
    }
  }
  return undefined;
}

function parseHairpinFromDirection(block: string): HairpinMark | undefined {
  const m = /<wedge\b[^>]*type\s*=\s*["']([^"']+)["']/i.exec(block);
  if (!m) return undefined;
  const t = m[1].toLowerCase();
  if (t === 'crescendo') return 'cresc-start';
  if (t === 'diminuendo') return 'dim-start';
  if (t === 'stop') return 'end';
  return undefined;
}

function parseNavigationFromWords(words: string): NavigationMark | undefined {
  const w = words.trim().toLowerCase();
  if (w === 'fine') return 'fine';
  if (w === 'd.c. al fine') return 'dc-al-fine';
  if (w === 'd.c. al coda') return 'dc-al-coda';
  if (w === 'd.s. al fine') return 'ds-al-fine';
  if (w === 'd.s. al coda') return 'ds-al-coda';
  if (w === 'to coda') return 'to-coda';
  return undefined;
}

/**
 * Parses an uncompressed MusicXML (.xml / .musicxml) document offline into a HymnSheet Score v2.
 * Extracts melody (voice 1 / staff 1), key, mid-song keyChanges, meter, dotted notes, triplets,
 * ties, slurs, articulations, fermatas, ornaments, breath marks, dynamics, hairpins, barlines,
 * voltas, navigation, up to 4 lyric verses, and chord symbols.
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
  let activeKey: KeySignature = { fifths: 0, mode: 'major' };
  let detectedPickup = false;
  let maxVerseSeen = 1;
  let multiVoiceWarned = false;
  let outOfRangeWarned = false;
  const measures: Measure[] = [];

  for (let mIdx = 0; mIdx < rawMeasures.length; mIdx++) {
    const mXml = rawMeasures[mIdx];

    if (mIdx === 0 && (/implicit\s*=\s*["']yes["']/i.test(mXml) || /number\s*=\s*["']0["']/i.test(mXml))) {
      detectedPickup = true;
    }

    let keyChange: KeySignature | undefined;
    const attrs = matchAllBlocks(mXml, 'attributes');
    for (const attr of attrs) {
      const divStr = getTagText(attr, 'divisions');
      if (divStr && Number(divStr) > 0) divisions = Number(divStr);

      const fifthsStr = getTagText(attr, 'fifths');
      if (fifthsStr !== null) {
        const fifths = Math.max(-7, Math.min(7, Math.trunc(Number(fifthsStr))));
        const modeStr = (getTagText(attr, 'mode') ?? 'major').toLowerCase();
        const parsedKey: KeySignature = { fifths, mode: modeStr === 'minor' ? 'minor' : 'major' };
        if (mIdx === 0) {
          key = parsedKey;
          activeKey = parsedKey;
        } else if (parsedKey.fifths !== activeKey.fifths || parsedKey.mode !== activeKey.mode) {
          keyChange = parsedKey;
          activeKey = parsedKey;
        }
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

    // Parse barlines (left & right) and volta endings
    let barlineStart: BarlineStart | undefined;
    let barlineEnd: BarlineEnd | undefined;
    let ending: VoltaEnding | undefined;
    const barlineBlocks = matchAllBlocks(mXml, 'barline');
    for (const bBlock of barlineBlocks) {
      const isLeft = /location\s*=\s*["']left["']/i.test(bBlock);
      const barStyle = (getTagText(bBlock, 'bar-style') ?? '').toLowerCase();
      const repeatForward = /<repeat\b[^>]*direction\s*=\s*["']forward["']/i.test(bBlock);
      const repeatBackward = /<repeat\b[^>]*direction\s*=\s*["']backward["']/i.test(bBlock);
      const endingMatch = /<ending\b[^>]*number\s*=\s*["']([^"']+)["']/i.exec(bBlock);

      if (endingMatch) {
        const num = endingMatch[1].trim();
        if (num === '1' || num === '2' || num === '1,2') ending = num;
      }
      if (isLeft && repeatForward) {
        barlineStart = 'repeat-start';
      } else if (!isLeft) {
        if (repeatBackward) barlineEnd = 'repeat-end';
        else if (barStyle === 'light-light') barlineEnd = 'double';
        else if (barStyle === 'light-heavy' && mIdx < rawMeasures.length - 1) barlineEnd = 'final';
      }
    }

    const section = getTagText(mXml, 'rehearsal') ?? undefined;
    let navigation: NavigationMark | undefined;
    let expression: string | undefined;

    // Walk sequential tokens (<direction>, <harmony>, and <note>) in document order
    const tokenRe = /<(direction|harmony|note)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi;
    let pendingChord: string | undefined;
    let pendingDynamic: DynamicLevel | undefined;
    let pendingHairpin: HairpinMark | undefined;
    const rawEntries: Entry[] = [];
    let match: RegExpExecArray | null;

    while ((match = tokenRe.exec(mXml)) !== null) {
      const tag = match[1].toLowerCase();
      const block = match[0];

      if (tag === 'direction') {
        if (/<segno\b/i.test(block)) navigation = 'segno';
        else if (/<coda\b/i.test(block)) navigation = 'coda';

        const dyn = parseDynamicFromDirection(block);
        if (dyn) pendingDynamic = dyn;
        const hp = parseHairpinFromDirection(block);
        if (hp) pendingHairpin = hp;

        const words = getTagText(block, 'words');
        if (words) {
          const nav = parseNavigationFromWords(words);
          if (nav) navigation = nav;
          else if (/font-style\s*=\s*["']italic["']/i.test(block)) expression = words.slice(0, 48);
        }
        continue;
      }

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
      const isTriplet =
        /<time-modification\b[\s\S]*?<actual-notes>\s*3\s*<\/actual-notes>[\s\S]*?<normal-notes>\s*2\s*<\/normal-notes>/i.test(
          block,
        );
      const tuplet: TupletType | undefined = isTriplet ? 3 : undefined;

      const typeDur = typeTagToBaseDuration(getTagText(block, 'type'));
      let duration: BaseDuration;
      let dotted: boolean | undefined;
      if (isTriplet && typeDur) {
        duration = typeDur;
        dotted = /<dot\s*\/>/i.test(block) && canDotDuration(duration) ? true : undefined;
      } else {
        const durText = getTagText(block, 'duration');
        const rawSixteenths = durText ? (Number(durText) / divisions) * 4 : 4;
        const q = quantizeDurationTicks(rawSixteenths);
        duration = q.duration;
        dotted = q.dotted;
      }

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
      let slur: SlurMark | undefined;
      if (pitch !== null) {
        if (/<slur\b[^>]*type\s*=\s*["']start["']/i.test(block)) slur = 'start';
        else if (/<slur\b[^>]*type\s*=\s*["']stop["']/i.test(block)) slur = 'end';
      }
      const fermata = /<fermata\b/i.test(block) || undefined;

      let articulation: Articulation | undefined;
      if (pitch !== null) {
        if (/<strong-accent\b/i.test(block)) articulation = 'marcato';
        else if (/<accent\b/i.test(block)) articulation = 'accent';
        else if (/<staccato\b/i.test(block)) articulation = 'staccato';
        else if (/<tenuto\b/i.test(block)) articulation = 'tenuto';
      }

      let breathAfter: BreathMark | undefined;
      if (/<caesura\b/i.test(block)) breathAfter = 'caesura';
      else if (/<breath-mark\b/i.test(block)) breathAfter = 'breath';

      let ornament: Ornament | undefined;
      if (pitch !== null) {
        if (/<trill-mark\b/i.test(block)) ornament = 'trill';
        else if (/<mordent\b/i.test(block)) ornament = 'mordent';
        else if (/<turn\b/i.test(block)) ornament = 'turn';
      }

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
        ...(slur ? { slur } : {}),
        ...(tuplet ? { tuplet } : {}),
        ...(articulation ? { articulation } : {}),
        ...(fermata ? { fermata: true } : {}),
        ...(ornament ? { ornament } : {}),
        ...(breathAfter ? { breathAfter } : {}),
        ...(pendingDynamic ? { dynamic: pendingDynamic } : {}),
        ...(pendingHairpin ? { hairpin: pendingHairpin } : {}),
        ...(lyrics ? { lyrics } : {}),
        ...(pendingChord ? { chord: pendingChord } : {}),
      };
      pendingChord = undefined;
      pendingDynamic = undefined;
      pendingHairpin = undefined;
      rawEntries.push(entry);
    }

    const capacity = meterTicks(meter);
    const { entries, trimmed } = fitTicksIntoEntries(rawEntries, capacity);
    if (trimmed) {
      warnings.push(`Ô nhịp ${mIdx + 1} có tổng phách vượt nhịp ${meter}, đã tự cân chỉnh vừa khung.`);
    }

    const totalTicks = entries.reduce((sum, e) => sum + entryTicks(e), 0);
    if (mIdx === 0 && rawMeasures.length > 1 && totalTicks > 0 && totalTicks < capacity - 0.5) {
      detectedPickup = true;
    }

    measures.push({
      ...(section ? { section } : {}),
      ...(keyChange ? { keyChange } : {}),
      ...(barlineStart ? { barlineStart } : {}),
      ...(barlineEnd ? { barlineEnd } : {}),
      ...(ending ? { ending } : {}),
      ...(navigation ? { navigation } : {}),
      ...(expression ? { expression } : {}),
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
