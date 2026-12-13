export type BaseDuration = 16 | 8 | 4 | 2 | 1;
export type Meter = '2/4' | '3/4' | '4/4' | '6/8';
export type Accidental = -1 | 0 | 1;

export type NormalizedPitch = {
  step: number;
  alter: Accidental;
};

export type NormalizedEntry = {
  pitch: NormalizedPitch | null;
  duration: BaseDuration;
  dotted?: boolean;
  tieToNext?: boolean;
  lyrics?: string[];
  chord?: string;
};

export type NormalizedMeasure = {
  section?: string;
  entries: NormalizedEntry[];
};

export type NormalizedScore = {
  version: 2;
  id: string;
  title: string;
  meter: Meter;
  key: { fifths: number; mode: 'major' | 'minor' };
  pickup?: boolean;
  verseCount: number;
  measures: NormalizedMeasure[];
  updatedAt: number;
};

export type NormalizedScanOutput = {
  score: NormalizedScore;
  warnings: string[];
};

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const MIN_STEP = -7;
const MAX_STEP = 18;

function meterCapacity(meter: Meter): number {
  switch (meter) {
    case '2/4': return 8;
    case '3/4': return 12;
    case '4/4': return 16;
    case '6/8': return 12;
  }
}

function canDot(d: BaseDuration): boolean {
  return d === 8 || d === 4 || d === 2;
}

function ticksOf(entry: Pick<NormalizedEntry, 'duration' | 'dotted'>): number {
  return entry.dotted && canDot(entry.duration) ? (entry.duration * 3) / 2 : entry.duration;
}

function parseDuration(raw: unknown): BaseDuration {
  if (raw === 16 || raw === 8 || raw === 4 || raw === 2 || raw === 1) return raw;
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'whole' || s === '1') return 16;
  if (s === 'half' || s === '1/2') return 8;
  if (s === 'quarter' || s === '1/4') return 4;
  if (s === 'eighth' || s === '1/8') return 2;
  if (s === 'sixteenth' || s === '1/16') return 1;
  return 4;
}

function parsePitch(raw: unknown): { pitch: NormalizedPitch | null; clamped: boolean } {
  if (raw === null || raw === undefined) return { pitch: null, clamped: false };
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { step?: unknown; alter?: unknown };
    if (typeof obj.step === 'number' && Number.isInteger(obj.step)) {
      let step = obj.step;
      let clamped = false;
      while (step < MIN_STEP) {
        step += 7;
        clamped = true;
      }
      while (step > MAX_STEP) {
        step -= 7;
        clamped = true;
      }
      const alter: Accidental = obj.alter === 1 ? 1 : obj.alter === -1 ? -1 : 0;
      return { pitch: { step, alter }, clamped };
    }
  }

  const text = String(raw).trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/♮/g, '');
  if (!text || text.toLowerCase() === 'rest' || text.toLowerCase() === 'r') {
    return { pitch: null, clamped: false };
  }
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(text);
  if (!match) return { pitch: null, clamped: false };
  const letter = LETTERS.indexOf(match[1].toUpperCase() as (typeof LETTERS)[number]);
  const alter: Accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  let step = (Number(match[3]) - 4) * 7 + letter;
  let clamped = false;
  while (step < MIN_STEP) {
    step += 7;
    clamped = true;
  }
  while (step > MAX_STEP) {
    step -= 7;
    clamped = true;
  }
  return { pitch: { step, alter }, clamped };
}

function normalizeChord(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/♯/g, '#').replace(/♭/g, 'b');
  if (!cleaned) return undefined;
  const match = /^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g])([#b]?))?$/.exec(cleaned);
  if (!match) return undefined;
  const [, r, ra, q, b, ba] = match;
  return `${r.toUpperCase()}${ra}${q}${b ? `/${b.toUpperCase()}${ba ?? ''}` : ''}`;
}

function quantizeTicks(ticks: number): { duration: BaseDuration; dotted?: boolean } {
  const options: { ticks: number; duration: BaseDuration; dotted?: boolean }[] = [
    { ticks: 16, duration: 16 },
    { ticks: 12, duration: 8, dotted: true },
    { ticks: 8, duration: 8 },
    { ticks: 6, duration: 4, dotted: true },
    { ticks: 4, duration: 4 },
    { ticks: 3, duration: 2, dotted: true },
    { ticks: 2, duration: 2 },
    { ticks: 1, duration: 1 },
  ];
  for (const opt of options) {
    if (opt.ticks <= ticks) return opt.dotted ? { duration: opt.duration, dotted: true } : { duration: opt.duration };
  }
  return { duration: 1 };
}

/**
 * Extracts a JSON object from raw LLM output, tolerating markdown fences or surrounding text.
 */
export function extractJsonObject(rawText: string): Record<string, unknown> {
  const stripped = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Model AI không trả về dữ liệu JSON hợp lệ.');
  }

  const parsed: unknown = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Dữ liệu JSON nhận diện không đúng cấu trúc bản nhạc.');
  }
  return parsed as Record<string, unknown>;
}

/**
 * Validates, sanitizes, and quantizes raw AI output into a strictly valid HymnSheet Score v2.
 */
export function normalizeScannedPayload(
  raw: Record<string, unknown>,
  fallbackTitle = 'Bản nhạc quét từ tài liệu',
): NormalizedScanOutput {
  const warnings: string[] = [];
  if (Array.isArray(raw.warnings)) {
    for (const w of raw.warnings) {
      if (typeof w === 'string' && w.trim()) warnings.push(w.trim());
    }
  }

  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 100) : fallbackTitle;

  const rawMeter = typeof raw.meter === 'string' ? raw.meter.trim() : '4/4';
  const meter: Meter =
    rawMeter === '2/4' || rawMeter === '3/4' || rawMeter === '4/4' || rawMeter === '6/8'
      ? rawMeter
      : '4/4';
  if (rawMeter !== meter && rawMeter) {
    warnings.push(`Nhịp "${rawMeter}" chưa hỗ trợ, đã chuyển sang ${meter}.`);
  }

  const rawKey = raw.key && typeof raw.key === 'object' ? (raw.key as Record<string, unknown>) : {};
  const fifthsNum = typeof rawKey.fifths === 'number' && Number.isFinite(rawKey.fifths)
    ? Math.max(-7, Math.min(7, Math.trunc(rawKey.fifths)))
    : 0;
  const mode: 'major' | 'minor' = rawKey.mode === 'minor' ? 'minor' : 'major';
  const pickup = Boolean(raw.pickup);

  const capacity = meterCapacity(meter);
  const rawMeasures = Array.isArray(raw.measures) ? raw.measures : [];
  let maxVerses =
    typeof raw.verseCount === 'number' && Number.isInteger(raw.verseCount)
      ? Math.max(1, Math.min(4, raw.verseCount))
      : 1;

  let anyClamped = false;
  const measures: NormalizedMeasure[] = [];

  for (let mIdx = 0; mIdx < rawMeasures.length; mIdx++) {
    const item = rawMeasures[mIdx];
    const mObj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const section =
      typeof mObj.section === 'string' && mObj.section.trim()
        ? mObj.section.trim().slice(0, 24)
        : undefined;
    const rawEntries = Array.isArray(mObj.entries) ? mObj.entries : [];

    const fitted: NormalizedEntry[] = [];
    let usedTicks = 0;
    let overflowed = false;

    for (const rawEntry of rawEntries) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const eObj = rawEntry as Record<string, unknown>;
      const { pitch, clamped } = parsePitch(eObj.pitch);
      if (clamped) anyClamped = true;

      let duration = parseDuration(eObj.duration);
      let dotted = Boolean(eObj.dotted) && canDot(duration);
      const tieToNext = Boolean(eObj.tieToNext) && pitch !== null;
      const chord = normalizeChord(eObj.chord);

      let lyrics: string[] | undefined;
      if (pitch !== null && Array.isArray(eObj.lyrics)) {
        const cleanedLyrics = eObj.lyrics
          .slice(0, 4)
          .map(l => (typeof l === 'string' ? l.trim() : ''));
        if (cleanedLyrics.some(Boolean)) {
          lyrics = cleanedLyrics;
          if (cleanedLyrics.length > maxVerses) maxVerses = cleanedLyrics.length;
        }
      }

      const len = ticksOf({ duration, dotted });
      if (usedTicks + len <= capacity) {
        fitted.push({
          pitch,
          duration,
          ...(dotted ? { dotted: true } : {}),
          ...(tieToNext ? { tieToNext: true } : {}),
          ...(lyrics ? { lyrics } : {}),
          ...(chord ? { chord } : {}),
        });
        usedTicks += len;
      } else {
        const remaining = capacity - usedTicks;
        if (remaining >= 1) {
          const q = quantizeTicks(remaining);
          fitted.push({
            pitch,
            duration: q.duration,
            ...(q.dotted ? { dotted: true } : {}),
            ...(lyrics ? { lyrics } : {}),
            ...(chord ? { chord } : {}),
          });
          usedTicks += ticksOf(q);
        }
        overflowed = true;
      }
    }

    if (overflowed) {
      warnings.push(`Ô nhịp ${mIdx + 1} dư phách so với nhịp ${meter}, đã tự cân chỉnh vừa ô.`);
    }

    measures.push({
      ...(section ? { section } : {}),
      entries: fitted,
    });
  }

  if (anyClamped) {
    warnings.push('Một vài nốt vượt quãng khóa Sol đã được dịch quãng tám vào vùng hiển thị.');
  }
  if (measures.length === 0) {
    measures.push({ entries: [] });
    warnings.push('Không nhận diện được ô nhịp nào từ ảnh. Hãy thử chụp ảnh rõ nét, thẳng và đủ sáng hơn.');
  }

  return {
    score: {
      version: 2,
      id: Date.now().toString(36) + Math.random().toString(36).slice(2),
      title,
      meter,
      key: { fifths: fifthsNum, mode },
      pickup,
      verseCount: maxVerses,
      measures,
      updatedAt: Date.now(),
    },
    warnings,
  };
}
