import { coerceScore } from '../score';
import {
  canDotDuration,
  entryTicks,
  MAX_RENDER_STEP,
  MAX_VERSES,
  meterTicks,
  MIN_RENDER_STEP,
  parsePitchString,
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

function freshId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function parseDurationValue(raw: unknown): BaseDuration {
  if (raw === 16 || raw === 8 || raw === 4 || raw === 2 || raw === 1) return raw;
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'whole' || s === '1') return 16;
  if (s === 'half' || s === '1/2') return 8;
  if (s === 'quarter' || s === '1/4') return 4;
  if (s === 'eighth' || s === '1/8') return 2;
  if (s === 'sixteenth' || s === '1/16') return 1;
  return 4;
}

function parsePitchValue(raw: unknown): { pitch: Pitch | null; clamped: boolean } {
  if (raw === null || raw === undefined) return { pitch: null, clamped: false };

  if (typeof raw === 'number' && Number.isInteger(raw)) {
    let step = raw;
    let clamped = false;
    while (step < MIN_RENDER_STEP) {
      step += 7;
      clamped = true;
    }
    while (step > MAX_RENDER_STEP) {
      step -= 7;
      clamped = true;
    }
    return { pitch: { step, alter: 0 }, clamped };
  }

  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { step?: unknown; alter?: unknown };
    if (typeof obj.step === 'number' && Number.isInteger(obj.step)) {
      let step = obj.step;
      let clamped = false;
      while (step < MIN_RENDER_STEP) {
        step += 7;
        clamped = true;
      }
      while (step > MAX_RENDER_STEP) {
        step -= 7;
        clamped = true;
      }
      const alter: Accidental = obj.alter === 1 ? 1 : obj.alter === -1 ? -1 : 0;
      return { pitch: { step, alter }, clamped };
    }
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'rest' || trimmed.toLowerCase() === 'r') {
      return { pitch: null, clamped: false };
    }
    const parsed = parsePitchString(trimmed);
    if (!parsed) return { pitch: null, clamped: false };
    let step = parsed.step;
    let clamped = false;
    while (step < MIN_RENDER_STEP) {
      step += 7;
      clamped = true;
    }
    while (step > MAX_RENDER_STEP) {
      step -= 7;
      clamped = true;
    }
    return { pitch: { step, alter: parsed.alter }, clamped };
  }

  return { pitch: null, clamped: false };
}

function quantizeFitTicks(remaining: number): { duration: BaseDuration; dotted?: boolean } {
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
  for (const item of table) {
    if (item.ticks <= remaining) {
      return item.dotted ? { duration: item.duration, dotted: true } : { duration: item.duration };
    }
  }
  return { duration: 1 };
}

/**
 * Parses a HymnSheet JSON string into a strictly valid Score v2 + warnings.
 * Supports:
 * 1. Native Score v2 JSON (and legacy Score v1 JSON)
 * 2. Wrapped `{ "score": { ... } }` or array `[ { ... } ]`
 * 3. Human-friendly authoring JSON (`pitch: "G4" | "F#4" | "rest"`, `duration: "quarter" | "half"`, no `id`/`version` required)
 */
export function parseJsonToScore(jsonText: string, fallbackTitle = 'Bản nhạc nhập từ tệp .json'): ScanResult {
  const warnings: string[] = [];
  const trimmed = jsonText.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  if (!trimmed) {
    throw new Error('Nội dung tệp .json đang trống.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Nội dung tệp .json chưa đúng định dạng. Vui lòng kiểm tra lại.');
  }

  // Unwrap array or { score } wrapper
  let candidate: unknown = parsed;
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      throw new Error('Tệp .json không chứa bản nhạc nào.');
    }
    if (parsed.length > 1) {
      warnings.push(`Tệp .json có ${parsed.length} bản nhạc, đã chọn nhập bản đầu tiên.`);
    }
    candidate = parsed[0];
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    'score' in (parsed as Record<string, unknown>) &&
    typeof (parsed as Record<string, unknown>).score === 'object'
  ) {
    const wrapper = parsed as { score: unknown; warnings?: unknown };
    candidate = wrapper.score;
    if (Array.isArray(wrapper.warnings)) {
      for (const w of wrapper.warnings) {
        if (typeof w === 'string' && w.trim()) warnings.push(w.trim());
      }
    }
  }

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('Tệp .json chưa đúng cấu trúc bản nhạc hợp lệ.');
  }

  // Fast path: already valid native v2 or legacy v1 score
  const coerced = coerceScore(candidate);
  if (coerced) {
    return {
      score: {
        ...coerced,
        id: freshId(),
        updatedAt: Date.now(),
      },
      warnings,
    };
  }

  // Friendly JSON path (string pitches like "G4"/"F#4"/"rest", string durations like "quarter", optional id/version)
  const raw = candidate as Record<string, unknown>;
  if (!Array.isArray(raw.measures) || raw.measures.length === 0) {
    throw new Error('Tệp .json cần có ít nhất 1 ô nhịp.');
  }

  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 100) : fallbackTitle;

  const rawMeter = raw.meter === 3 ? '3/4' : raw.meter === 4 ? '4/4' : String(raw.meter ?? '4/4').trim();
  const meter: Meter =
    rawMeter === '2/4' || rawMeter === '3/4' || rawMeter === '4/4' || rawMeter === '6/8'
      ? rawMeter
      : '4/4';
  if (raw.meter !== undefined && rawMeter !== meter) {
    warnings.push(`Nhịp "${rawMeter}" chưa hỗ trợ, đã quy đổi sang ${meter}.`);
  }

  const rawKey = raw.key && typeof raw.key === 'object' ? (raw.key as Record<string, unknown>) : {};
  const fifths =
    typeof rawKey.fifths === 'number' && Number.isFinite(rawKey.fifths)
      ? Math.max(-7, Math.min(7, Math.trunc(rawKey.fifths)))
      : 0;
  const mode: KeySignature['mode'] = rawKey.mode === 'minor' ? 'minor' : 'major';
  const pickup = Boolean(raw.pickup);

  let verseCount =
    typeof raw.verseCount === 'number' && Number.isInteger(raw.verseCount)
      ? Math.max(1, Math.min(MAX_VERSES, raw.verseCount))
      : 1;

  const capacity = meterTicks(meter);
  let anyClamped = false;
  const measures: Measure[] = [];

  for (let mIdx = 0; mIdx < raw.measures.length; mIdx++) {
    const rawMeasure = raw.measures[mIdx];
    const mObj = Array.isArray(rawMeasure)
      ? { entries: rawMeasure }
      : rawMeasure && typeof rawMeasure === 'object'
        ? (rawMeasure as Record<string, unknown>)
        : {};

    const section =
      typeof mObj.section === 'string' && mObj.section.trim()
        ? mObj.section.trim().slice(0, 24)
        : undefined;
    const expression =
      typeof mObj.expression === 'string' && mObj.expression.trim()
        ? mObj.expression.trim().slice(0, 48)
        : undefined;

    let keyChange: KeySignature | undefined;
    if (mObj.keyChange && typeof mObj.keyChange === 'object') {
      const kc = mObj.keyChange as Record<string, unknown>;
      if (typeof kc.fifths === 'number' && Number.isFinite(kc.fifths)) {
        keyChange = {
          fifths: Math.max(-7, Math.min(7, Math.trunc(kc.fifths))),
          mode: kc.mode === 'minor' ? 'minor' : 'major',
        };
      }
    }

    const barlineStart = mObj.barlineStart === 'repeat-start' ? 'repeat-start' as const : undefined;
    const barlineEnd =
      mObj.barlineEnd === 'single' ||
      mObj.barlineEnd === 'double' ||
      mObj.barlineEnd === 'repeat-start' ||
      mObj.barlineEnd === 'repeat-end' ||
      mObj.barlineEnd === 'repeat-both' ||
      mObj.barlineEnd === 'final'
        ? mObj.barlineEnd
        : undefined;
    const ending =
      mObj.ending === '1' || mObj.ending === '2' || mObj.ending === '1,2'
        ? mObj.ending
        : undefined;
    const navigation =
      mObj.navigation === 'segno' ||
      mObj.navigation === 'coda' ||
      mObj.navigation === 'dc-al-fine' ||
      mObj.navigation === 'dc-al-coda' ||
      mObj.navigation === 'ds-al-fine' ||
      mObj.navigation === 'ds-al-coda' ||
      mObj.navigation === 'fine' ||
      mObj.navigation === 'to-coda'
        ? mObj.navigation
        : undefined;

    const rawEntries = Array.isArray(mObj.entries) ? mObj.entries : [];

    const entries: Entry[] = [];
    let used = 0;
    let overflowed = false;

    for (const rawEntry of rawEntries) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const eObj = rawEntry as Record<string, unknown>;
      const { pitch, clamped } = parsePitchValue(eObj.pitch);
      if (clamped) anyClamped = true;

      const duration = parseDurationValue(eObj.duration);
      const dotted = Boolean(eObj.dotted) && canDotDuration(duration);
      const tieToNext = Boolean(eObj.tieToNext) && pitch !== null;
      const slur =
        pitch !== null && (eObj.slur === 'start' || eObj.slur === 'end') ? eObj.slur : undefined;
      const tuplet = eObj.tuplet === 3 ? (3 as const) : undefined;
      const articulation =
        pitch !== null &&
        (eObj.articulation === 'staccato' ||
          eObj.articulation === 'accent' ||
          eObj.articulation === 'tenuto' ||
          eObj.articulation === 'marcato')
          ? eObj.articulation
          : undefined;
      const fermata = Boolean(eObj.fermata) || undefined;
      const ornament =
        pitch !== null &&
        (eObj.ornament === 'trill' || eObj.ornament === 'mordent' || eObj.ornament === 'turn')
          ? eObj.ornament
          : undefined;
      const breathAfter =
        eObj.breathAfter === 'breath' || eObj.breathAfter === 'caesura'
          ? eObj.breathAfter
          : undefined;
      const dynamic =
        eObj.dynamic === 'pp' ||
        eObj.dynamic === 'p' ||
        eObj.dynamic === 'mp' ||
        eObj.dynamic === 'mf' ||
        eObj.dynamic === 'f' ||
        eObj.dynamic === 'ff' ||
        eObj.dynamic === 'sfz'
          ? eObj.dynamic
          : undefined;
      const hairpin =
        eObj.hairpin === 'cresc-start' ||
        eObj.hairpin === 'dim-start' ||
        eObj.hairpin === 'end'
          ? eObj.hairpin
          : undefined;
      const chord = typeof eObj.chord === 'string' ? normalizeChordSymbol(eObj.chord) : undefined;

      let lyrics: string[] | undefined;
      if (pitch !== null) {
        if (typeof eObj.lyric === 'string' && eObj.lyric.trim()) {
          lyrics = [eObj.lyric.trim()];
        } else if (Array.isArray(eObj.lyrics)) {
          const cleaned = eObj.lyrics
            .slice(0, MAX_VERSES)
            .map(l => (typeof l === 'string' ? l.trim() : ''));
          if (cleaned.some(Boolean)) {
            lyrics = cleaned;
            if (cleaned.length > verseCount) verseCount = cleaned.length;
          }
        }
      }

      const len = entryTicks({ duration, dotted, tuplet });
      if (used + len <= capacity + 1e-4) {
        entries.push({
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
          ...(dynamic ? { dynamic } : {}),
          ...(hairpin ? { hairpin } : {}),
          ...(lyrics ? { lyrics } : {}),
          ...(chord ? { chord } : {}),
        });
        used += len;
      } else {
        const remaining = capacity - used;
        if (remaining >= 1) {
          const fitted = quantizeFitTicks(remaining);
          entries.push({
            pitch,
            duration: fitted.duration,
            ...(fitted.dotted ? { dotted: true } : {}),
            ...(lyrics ? { lyrics } : {}),
            ...(chord ? { chord } : {}),
          });
          used += entryTicks(fitted);
        }
        overflowed = true;
      }
    }

    if (overflowed) {
      warnings.push(`Ô nhịp ${mIdx + 1} dư phách so với nhịp ${meter}, đã tự cân chỉnh vừa khung.`);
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

  if (anyClamped) {
    warnings.push('Một vài nốt vượt quãng khóa Sol đã được dịch quãng tám về vùng hiển thị.');
  }

  const composer =
    typeof raw.composer === 'string' && raw.composer.trim()
      ? raw.composer.trim().slice(0, 80)
      : undefined;
  const tempo =
    typeof raw.tempo === 'string' && raw.tempo.trim()
      ? raw.tempo.trim().slice(0, 40)
      : undefined;

  const score: Score = {
    version: 2,
    id: freshId(),
    title,
    ...(composer ? { composer } : {}),
    ...(tempo ? { tempo } : {}),
    meter,
    key: { fifths, mode },
    pickup,
    verseCount,
    measures,
    updatedAt: Date.now(),
  };

  return { score, warnings };
}

/** Ready-to-import friendly sample JSON for testing and templating */
export const SAMPLE_SCORE_JSON = JSON.stringify(
  {
    title: 'Khúc Ca Tạ Ơn',
    composer: 'Khuyết danh',
    tempo: '♩ = 84 · Khoan thai',
    meter: '4/4',
    key: { fifths: 1, mode: 'major' },
    pickup: false,
    verseCount: 2,
    measures: [
      {
        section: 'ĐK',
        entries: [
          { pitch: 'G4', duration: 'quarter', dotted: true, chord: 'G', lyrics: ['Chúa', 'Xin'] },
          { pitch: 'A4', duration: 'eighth', lyrics: ['là', 'dâng'] },
          { pitch: 'B4', duration: 'quarter', lyrics: ['ánh', 'lên'] },
          { pitch: 'D5', duration: 'quarter', lyrics: ['sáng', 'Ngài'] },
        ],
      },
      {
        entries: [
          { pitch: 'E5', duration: 'half', chord: 'Em', lyrics: ['dẫn', 'trọn'] },
          { pitch: 'D5', duration: 'quarter', lyrics: ['đưa', 'niềm'] },
          { pitch: 'B4', duration: 'quarter', lyrics: ['đời', 'tin'] },
        ],
      },
      {
        entries: [
          { pitch: 'C5', duration: 'half', chord: 'C', lyrics: ['con', 'yêu'] },
          { pitch: 'A4', duration: 'quarter', chord: 'D7/F#', lyrics: ['mãi', 'mến'] },
          { pitch: 'F#4', duration: 'quarter', lyrics: ['không', 'thiết'] },
        ],
      },
      {
        entries: [
          { pitch: 'G4', duration: 'whole', chord: 'G', lyrics: ['thôi.', 'tha.'] },
        ],
      },
    ],
  },
  null,
  2,
);
