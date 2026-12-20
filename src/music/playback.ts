import { entryTicks, meterTicks, mod, pitchToMidi, samePitch } from './theory';
import { normalizeChordSymbol } from './transpose';
import type {
  DynamicLevel,
  Measure,
  Meter,
  PlaybackInstrument,
  PlaybackLoopRange,
  Score,
} from './types';

export type PlaybackCursor = {
  measureIndex: number;
  entryIndex: number;
};

export type PlaybackNoteSpan = {
  startBeat: number;
  endBeat: number;
  measureIndex: number;
  entryIndex: number;
  playOrderStep: number;
  activeChordSymbol: string | null;
  activeChordMeasureIndex: number | null;
  activeChordEntryIndex: number | null;
  nextChordSymbol: string | null;
};

export type PlaybackFrame = {
  beat: number;
  measureIndex: number;
  entryIndex: number;
  playOrderStep: number;
  /** 0..1 continuous progress within the active note/entry span */
  entryProgress: number;
  activeChordSymbol: string | null;
  activeChordMeasureIndex: number | null;
  activeChordEntryIndex: number | null;
  nextChordSymbol: string | null;
};

export type CountInBeat = {
  beatOffset: number;
  label: number;
  accented: boolean;
};

export type PlaybackMelodyEvent = {
  kind: 'melody';
  /** Start time in quarter-note beats from start of timeline */
  startBeat: number;
  /** Sounding duration in quarter-note beats (after staccato/tenuto/fermata/tie merging) */
  durationBeats: number;
  midi: number;
  /** 0..1 normalized velocity */
  velocity: number;
  measureIndex: number;
  entryIndex: number;
};

export type PlaybackChordEvent = {
  kind: 'chord';
  startBeat: number;
  durationBeats: number;
  midis: number[];
  velocity: number;
  /** Milliseconds between rolled notes (e.g. guitar strum) */
  strumMs: number;
  measureIndex: number;
  entryIndex: number;
  symbol: string;
};

export type PlaybackClickEvent = {
  kind: 'click';
  startBeat: number;
  accented: boolean;
  measureIndex: number;
};

export type PlaybackCursorEvent = {
  kind: 'cursor';
  startBeat: number;
  measureIndex: number;
  entryIndex: number;
};

export type PlaybackEvent =
  | PlaybackMelodyEvent
  | PlaybackChordEvent
  | PlaybackClickEvent
  | PlaybackCursorEvent;

export type PlaybackTimeline = {
  events: PlaybackEvent[];
  /** Ordered non-overlapping entry/measure spans for 60fps continuous playhead interpolation */
  noteSpans: PlaybackNoteSpan[];
  totalBeats: number;
  /** First timeline beat for each measureIndex (used for instant touch-to-seek) */
  measureStartBeats: Record<number, number>;
  /** Ordered measure indices actually included in this timeline */
  playOrder: number[];
};

export type AccompanimentStyle = 'block' | 'arpeggio';
export type ArpeggioPattern = 'up-down' | 'ballad' | 'alberti' | 'guitar-strum';

export type PlaybackTimelineOptions = {
  instrument?: PlaybackInstrument;
  /** 'block' = đánh cả hợp âm; 'arpeggio' = rải từng nốt của hợp âm */
  accompanimentStyle?: AccompanimentStyle;
  arpeggioPattern?: ArpeggioPattern;
  startMeasureIndex?: number;
  loopRange?: PlaybackLoopRange | null;
  expandRepeats?: boolean;
};

const ROOT_PC_MAP: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  'B#': 0,
};

const DYNAMIC_VELOCITY: Record<DynamicLevel, number> = {
  pp: 0.34,
  p: 0.46,
  mp: 0.58,
  mf: 0.70,
  f: 0.84,
  ff: 0.94,
  sfz: 0.98,
};

/**
 * Parses any standard or extended chord symbol (including slash bass like `G/B`, `D7/F#`)
 * into a warm, balanced set of MIDI notes voiced comfortably below the melody range
 * (`E2–G3` for bass, `C3–G4` for upper harmony tones).
 */
export function chordSymbolToMidiNotes(symbol: string): number[] {
  const clean = normalizeChordSymbol(symbol);
  if (!clean) return [];

  const match = clean.match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
  if (!match) return [];

  const [, rootStr, rawQuality, bassStr] = match;
  const rootPc = ROOT_PC_MAP[rootStr];
  if (rootPc === undefined) return [];
  const bassPc = bassStr && ROOT_PC_MAP[bassStr] !== undefined ? ROOT_PC_MAP[bassStr] : rootPc;

  const q = rawQuality.trim().replace(/[()]/g, '');
  const qLower = q.toLowerCase();

  let intervals: number[];
  if (qLower === '' || qLower === 'maj') {
    intervals = [0, 4, 7];
  } else if (qLower === 'm' || qLower === 'min') {
    intervals = [0, 3, 7];
  } else if (qLower === '7') {
    intervals = [0, 4, 7, 10];
  } else if (qLower === 'maj7' || qLower === 'm7+' || q === 'M7') {
    intervals = [0, 4, 7, 11];
  } else if (qLower === 'mmaj7' || qLower === 'minmaj7') {
    intervals = [0, 3, 7, 11];
  } else if (qLower === 'm7' || qLower === 'min7') {
    intervals = [0, 3, 7, 10];
  } else if (qLower === '9') {
    intervals = [0, 4, 7, 10, 14];
  } else if (qLower === 'maj9') {
    intervals = [0, 4, 7, 11, 14];
  } else if (qLower === 'm9' || qLower === 'min9') {
    intervals = [0, 3, 7, 10, 14];
  } else if (qLower === 'add9' || qLower === 'add2' || qLower === '2') {
    intervals = [0, 4, 7, 14];
  } else if (qLower === 'add4') {
    intervals = [0, 4, 5, 7];
  } else if (qLower === 'madd9' || qLower === 'madd2') {
    intervals = [0, 3, 7, 14];
  } else if (qLower === 'sus4' || qLower === 'sus') {
    intervals = [0, 5, 7];
  } else if (qLower === '7sus4') {
    intervals = [0, 5, 7, 10];
  } else if (qLower === 'sus2') {
    intervals = [0, 2, 7];
  } else if (qLower === 'dim') {
    intervals = [0, 3, 6];
  } else if (qLower === 'dim7') {
    intervals = [0, 3, 6, 9];
  } else if (qLower === 'm7b5' || qLower === 'ø7' || qLower === 'ø') {
    intervals = [0, 3, 6, 10];
  } else if (qLower === 'aug' || qLower === '+') {
    intervals = [0, 4, 8];
  } else if (qLower === '6') {
    intervals = [0, 4, 7, 9];
  } else if (qLower === 'm6') {
    intervals = [0, 3, 7, 9];
  } else if (qLower === '5') {
    intervals = [0, 7];
  } else if (qLower.startsWith('m') && !qLower.startsWith('maj')) {
    intervals = qLower.includes('7') ? [0, 3, 7, 10] : [0, 3, 7];
  } else if (qLower.includes('7')) {
    intervals = [0, 4, 7, 10];
  } else {
    intervals = [0, 4, 7];
  }

  // Place bass note warmly in E2 (40) .. Eb3 (51)
  let bassMidi = 36 + bassPc; // C2..B2
  if (bassMidi < 40) bassMidi += 12; // lift C2..Eb2 -> C3..Eb3 so phone speakers reproduce it clearly

  // Voice upper harmony tones cleanly in C3 (48) .. F4 (65) so they never crowd the vocal melody
  const upperSet = new Set<number>();
  for (const iv of intervals) {
    let note = 48 + rootPc + iv; // starts around C3..B3
    while (note > 65) note -= 12;
    while (note < 48) note += 12;
    // Keep at least a minor 3rd above bass to prevent muddy low clusters
    if (note <= bassMidi + 2) note += 12;
    upperSet.add(note);
  }

  return [bassMidi, ...Array.from(upperSet).sort((a, b) => a - b)];
}

/**
 * Expands musical repeat barlines (`|: :|`), 1st/2nd volta endings, and navigation jumps
 * (`D.C.`, `D.S.`, `Fine`, `To Coda`, `Coda`) into a flat, safe playback order of measure indices.
 */
export function expandMeasurePlayOrder(measures: Measure[]): number[] {
  const n = measures.length;
  if (n === 0) return [];

  const maxSteps = Math.max(16, n * 4);
  const order: number[] = [];

  const findSegno = (): number => {
    const idx = measures.findIndex(m => m.navigation === 'segno');
    return idx >= 0 ? idx : 0;
  };
  const findCoda = (): number => measures.findIndex(m => m.navigation === 'coda');

  let pos = 0;
  let repeatStart = 0;
  const repeatTaken = new Set<number>(); // bar indices whose repeat-end jump already fired
  let inDaCapoOrDalSegno = false;
  let jumpedFromNav = false;
  let passForRepeat = 1;

  while (pos >= 0 && pos < n && order.length < maxSteps) {
    const m = measures[pos];

    if (m.barlineStart === 'repeat-start') {
      repeatStart = pos;
    }

    // Handle 1st/2nd volta endings: on 2nd pass through a repeated section, skip '1' endings
    if (passForRepeat === 2 && m.ending === '1') {
      let skip = pos + 1;
      while (skip < n && measures[skip].ending === '1') skip++;
      if (skip < n) {
        pos = skip;
        continue;
      }
    }

    order.push(pos);

    // Fine stops playback on the D.C./D.S. return pass
    if (inDaCapoOrDalSegno && m.navigation === 'fine') {
      break;
    }

    // To Coda jumps to Coda on the D.C./D.S. return pass
    if (inDaCapoOrDalSegno && m.navigation === 'to-coda') {
      const codaIdx = findCoda();
      if (codaIdx >= 0 && codaIdx !== pos) {
        pos = codaIdx;
        continue;
      }
    }

    // Repeat end barline (`:|` or `:|:`)
    const isRepeatEnd = m.barlineEnd === 'repeat-end' || m.barlineEnd === 'repeat-both';
    if (isRepeatEnd && !repeatTaken.has(pos) && !inDaCapoOrDalSegno) {
      repeatTaken.add(pos);
      passForRepeat = 2;
      pos = repeatStart;
      continue;
    }

    if (m.barlineEnd === 'repeat-both') {
      repeatStart = pos + 1;
      passForRepeat = 1;
    } else if (m.ending === '2' && passForRepeat === 2) {
      passForRepeat = 1;
    }

    // D.C. / D.S. jumps (trigger once)
    if (!jumpedFromNav) {
      if (m.navigation === 'dc-al-fine' || m.navigation === 'dc-al-coda') {
        jumpedFromNav = true;
        inDaCapoOrDalSegno = true;
        passForRepeat = 1;
        pos = 0;
        continue;
      }
      if (m.navigation === 'ds-al-fine' || m.navigation === 'ds-al-coda') {
        jumpedFromNav = true;
        inDaCapoOrDalSegno = true;
        passForRepeat = 1;
        pos = findSegno();
        continue;
      }
    }

    pos += 1;
  }

  return order;
}

type RawChordSpan = {
  startBeat: number;
  endBeat: number;
  midis: number[];
  symbol: string;
  measureIndex: number;
  entryIndex: number;
  velocity: number;
  measureStartBeat: number;
  measureDurationBeats: number;
};

/**
 * Arpeggio (rải âm): plays the chord one note at a time on an eighth-note grid.
 * Pattern per bar: bass, then rising/falling through the upper chord tones.
 * Notes ring on (overlap) so the chord stays audible like a harp or fingerpicked guitar.
 */
export function realizeArpeggioSpan(
  span: RawChordSpan,
  instrument: PlaybackInstrument,
  meter: Meter,
  arpeggioPattern: ArpeggioPattern = 'up-down',
): PlaybackChordEvent[] {
  const dur = span.endBeat - span.startBeat;
  if (dur <= 0.05 || span.midis.length === 0) return [];

  const bass = span.midis[0];
  const upper = span.midis.length > 1 ? span.midis.slice(1) : [bass + 12];
  const ladder = [...upper, upper[0] + 12];
  const L = (i: number) => ladder[Math.min(i, ladder.length - 1)];
  const baseVel = Math.max(0.58, Math.min(0.86, span.velocity * 0.94));

  // Guitar Strum pattern: rhythmic down / down-up / up-down-up rolled strums
  if (arpeggioPattern === 'guitar-strum') {
    const out: PlaybackChordEvent[] = [];
    const step = 0.5;
    // Active eighth-note slots in a bar (0-indexed)
    const slots =
      meter === '2/4'
        ? [0, 2, 3]
        : meter === '3/4' || meter === '6/8'
          ? [0, 2, 3, 4, 5]
          : [0, 2, 3, 5, 6, 7];
    const barSlots = meter === '2/4' ? 4 : meter === '3/4' || meter === '6/8' ? 6 : 8;
    let k = 0;
    for (let t = span.startBeat; t < span.endBeat - 0.1; t += step, k++) {
      const gridIdx = Math.round((t - span.measureStartBeat) / step);
      const slot = ((gridIdx % barSlots) + barSlots) % barSlots;
      if (k > 0 && !slots.includes(slot)) continue;
      const isDownStrong = k === 0 || slot === 0;
      const isUpStroke = slot % 2 === 1;
      const midis = isDownStrong
        ? span.midis
        : isUpStroke
          ? [...upper].reverse()
          : upper;
      out.push({
        kind: 'chord',
        startBeat: t,
        durationBeats: Math.max(0.35, Math.min(span.endBeat - t, isDownStrong ? 1.5 : 0.75)),
        midis,
        velocity: isDownStrong ? baseVel * 0.98 : isUpStroke ? baseVel * 0.72 : baseVel * 0.84,
        strumMs: isDownStrong ? 18 : isUpStroke ? 10 : 14,
        measureIndex: span.measureIndex,
        entryIndex: span.entryIndex,
        symbol: span.symbol,
      });
    }
    return out;
  }

  // Pattern indices: -1 = bass, n >= 0 = ladder[n]
  let pattern: number[];
  if (arpeggioPattern === 'ballad') {
    pattern =
      meter === '2/4'
        ? [-1, 0, 1, 2]
        : meter === '4/4'
          ? [-1, 0, 1, 2, 0, 1, 2, 1]
          : [-1, 0, 1, 2, 1, 2];
  } else if (arpeggioPattern === 'alberti') {
    pattern =
      meter === '2/4'
        ? [-1, 2, 1, 2]
        : meter === '4/4'
          ? [-1, 2, 1, 2, -1, 2, 1, 2]
          : [-1, 2, 1, 2, 1, 2];
  } else {
    // 'up-down'
    pattern =
      meter === '2/4'
        ? [-1, 0, 1, 0]
        : meter === '4/4'
          ? [-1, 0, 1, 2, 1, 0, 1, 0]
          : [-1, 0, 1, 2, 1, 0];
  }

  const ring = instrument === 'organ' ? 4 : instrument === 'guitar' ? 2.5 : 2.0;
  const step = 0.5;
  const out: PlaybackChordEvent[] = [];
  let k = 0;
  for (let t = span.startBeat; t < span.endBeat - 0.1; t += step, k++) {
    const gridIdx = Math.round((t - span.measureStartBeat) / step);
    const p = k === 0 ? -1 : pattern[((gridIdx % pattern.length) + pattern.length) % pattern.length];
    const isBass = p === -1;
    const onBeat = Math.abs(t - Math.round(t)) < 0.01;
    const midi = isBass ? bass : L(p);
    out.push({
      kind: 'chord',
      startBeat: t,
      durationBeats: Math.max(0.4, Math.min(span.endBeat - t, isBass ? ring : ring * 0.75)),
      midis: [midi],
      velocity: isBass ? baseVel * 0.98 : onBeat ? baseVel * 0.80 : baseVel * 0.68,
      strumMs: 0,
      measureIndex: span.measureIndex,
      entryIndex: span.entryIndex,
      symbol: span.symbol,
    });
  }
  return out;
}

/**
 * Realizes a chord span into instrument-idiomatic accompaniment events:
 * - Organ: smooth sustained hymn pad for the full chord span
 * - Piano: gentle bass + chord pulses / arpeggios adapted to 4/4, 3/4, 6/8, 2/4
 * - Guitar: natural rolled nylon strum (`18 ms` spread) on main beats + soft finger-pluck
 */
function realizeAccompanimentSpan(
  span: RawChordSpan,
  instrument: PlaybackInstrument,
  meter: Meter,
): PlaybackChordEvent[] {
  const dur = span.endBeat - span.startBeat;
  if (dur <= 0.05 || span.midis.length === 0) return [];

  const bass = span.midis[0];
  const upper = span.midis.length > 1 ? span.midis.slice(1) : [bass + 12];
  const baseVel = Math.max(0.58, Math.min(0.86, span.velocity * 0.94));

  // Organ: full warm sustained pipes for the entire chord duration
  if (instrument === 'organ') {
    return [
      {
        kind: 'chord',
        startBeat: span.startBeat,
        durationBeats: Math.max(0.25, dur * 0.98),
        midis: span.midis,
        velocity: baseVel * 0.94,
        strumMs: 0,
        measureIndex: span.measureIndex,
        entryIndex: span.entryIndex,
        symbol: span.symbol,
      },
    ];
  }

  // Guitar: soft rolled strum on span entry, plus gentle pluck pulses if span lasts >= 2 beats
  if (instrument === 'guitar') {
    const out: PlaybackChordEvent[] = [];
    const pulseStep = meter === '6/8' ? 1.5 : meter === '3/4' ? 1.0 : 2.0;
    let cursor = span.startBeat;
    let pulseIdx = 0;

    while (cursor < span.endBeat - 0.1) {
      const remaining = span.endBeat - cursor;
      const stepDur = Math.min(pulseStep, remaining);
      const isMain = pulseIdx === 0;
      out.push({
        kind: 'chord',
        startBeat: cursor,
        durationBeats: Math.max(0.35, stepDur * 0.95),
        midis: isMain ? span.midis : upper,
        velocity: isMain ? baseVel * 0.98 : baseVel * 0.80,
        strumMs: isMain ? 18 : 10,
        measureIndex: span.measureIndex,
        entryIndex: span.entryIndex,
        symbol: span.symbol,
      });
      cursor += pulseStep;
      pulseIdx++;
    }
    return out;
  }

  // Piano: musical hymn accompaniment adapted to time signature!
  const out: PlaybackChordEvent[] = [];
  if (dur < 1.4) {
    // Short half-bar / 1-beat chord: single warm block chord
    out.push({
      kind: 'chord',
      startBeat: span.startBeat,
      durationBeats: Math.max(0.35, dur * 0.95),
      midis: span.midis,
      velocity: baseVel * 0.96,
      strumMs: 6,
      measureIndex: span.measureIndex,
      entryIndex: span.entryIndex,
      symbol: span.symbol,
    });
    return out;
  }

  if (meter === '3/4') {
    // Hymn waltz: beat 1 bass + warm triad, beats 2 & 3 gentle upper chord touches
    const steps = Math.min(3, Math.floor(dur + 0.01));
    for (let i = 0; i < steps; i++) {
      const t = span.startBeat + i;
      if (t >= span.endBeat - 0.05) break;
      const stepDur = i === 0 ? Math.min(dur, 1.8) : Math.min(1.0, span.endBeat - t);
      out.push({
        kind: 'chord',
        startBeat: t,
        durationBeats: Math.max(0.35, stepDur * 0.92),
        midis: i === 0 ? span.midis : upper,
        velocity: i === 0 ? baseVel * 0.98 : baseVel * 0.80,
        strumMs: i === 0 ? 5 : 0,
        measureIndex: span.measureIndex,
        entryIndex: span.entryIndex,
        symbol: span.symbol,
      });
    }
    return out;
  }

  if (meter === '6/8') {
    // Compound duple: 2 warm rolling compound beats (1.5 quarter-beats each)
    let cursor = span.startBeat;
    let idx = 0;
    while (cursor < span.endBeat - 0.1) {
      const rem = span.endBeat - cursor;
      const chunk = Math.min(1.5, rem);
      out.push({
        kind: 'chord',
        startBeat: cursor,
        durationBeats: Math.max(0.4, chunk * 0.95),
        midis: idx % 2 === 0 ? span.midis : upper,
        velocity: idx % 2 === 0 ? baseVel * 0.96 : baseVel * 0.82,
        strumMs: 12,
        measureIndex: span.measureIndex,
        entryIndex: span.entryIndex,
        symbol: span.symbol,
      });
      cursor += 1.5;
      idx++;
    }
    return out;
  }

  // 4/4 & 2/4: beat 1 warm bass+chord, beat 2 gentle upper pulse, beat 3 mid-bar support, beat 4 soft lift
  let offset = 0;
  let beatIdx = 0;
  while (span.startBeat + offset < span.endBeat - 0.1) {
    const t = span.startBeat + offset;
    const rem = span.endBeat - t;
    const step = Math.min(1.0, rem);
    const isStrong = beatIdx === 0;
    const isMid = beatIdx === 2;
    out.push({
      kind: 'chord',
      startBeat: t,
      durationBeats: isStrong ? Math.min(rem, 1.9) * 0.95 : Math.max(0.35, step * 0.88),
      midis: isStrong ? span.midis : isMid ? [bass, ...upper.slice(0, 2)] : upper,
      velocity: isStrong ? baseVel * 0.98 : isMid ? baseVel * 0.86 : baseVel * 0.74,
      strumMs: isStrong ? 6 : 0,
      measureIndex: span.measureIndex,
      entryIndex: span.entryIndex,
      symbol: span.symbol,
    });
    offset += 1.0;
    beatIdx++;
  }
  return out;
}

/**
 * Generates metronome clicks for a single measure according to its time signature and actual tick length.
 */
function buildMeasureClicks(
  meter: Meter,
  measureStartBeat: number,
  measureDurationBeats: number,
  measureIndex: number,
): PlaybackClickEvent[] {
  const clicks: PlaybackClickEvent[] = [];
  if (measureDurationBeats <= 0.05) return clicks;

  // 6/8 uses 6 eighth-note clicks (0.5 quarter beats each), accented on beat 1 (and gentle pulse on 4)
  if (meter === '6/8') {
    const step = 0.5;
    let idx = 0;
    while (idx * step < measureDurationBeats - 0.04) {
      clicks.push({
        kind: 'click',
        startBeat: measureStartBeat + idx * step,
        accented: idx === 0,
        measureIndex,
      });
      idx++;
    }
    return clicks;
  }

  // 4/4, 3/4, 2/4: quarter-note beats (1.0 beat each)
  let beat = 0;
  while (beat < measureDurationBeats - 0.04) {
    clicks.push({
      kind: 'click',
      startBeat: measureStartBeat + beat,
      accented: beat === 0,
      measureIndex,
    });
    beat += 1.0;
  }
  return clicks;
}

/**
 * Compiles a Score into a drift-free, quarter-note-beat timeline of melody notes,
 * instrument-adapted chord accompaniment, metronome clicks, and visual cursor updates.
 */
export function buildPlaybackTimeline(
  score: Score,
  options?: PlaybackTimelineOptions,
): PlaybackTimeline {
  const instrument: PlaybackInstrument = options?.instrument ?? 'piano';
  const accompanimentStyle: AccompanimentStyle = options?.accompanimentStyle ?? 'block';
  const expandRepeats = options?.expandRepeats ?? true;
  const loopRange = options?.loopRange ?? null;
  const totalMeasures = score.measures.length;

  if (totalMeasures === 0) {
    return { events: [], noteSpans: [], totalBeats: 0, measureStartBeats: {}, playOrder: [] };
  }

  let playOrder: number[];
  if (loopRange) {
    const lo = Math.max(0, Math.min(totalMeasures - 1, Math.min(loopRange.startMeasure, loopRange.endMeasure)));
    const hi = Math.max(0, Math.min(totalMeasures - 1, Math.max(loopRange.startMeasure, loopRange.endMeasure)));
    playOrder = [];
    for (let m = lo; m <= hi; m++) playOrder.push(m);
  } else {
    const fullOrder = expandRepeats
      ? expandMeasurePlayOrder(score.measures)
      : score.measures.map((_, idx) => idx);
    const startM = options?.startMeasureIndex ?? 0;
    if (startM > 0) {
      const startPos = fullOrder.findIndex(mIdx => mIdx === startM);
      playOrder = startPos >= 0 ? fullOrder.slice(startPos) : fullOrder;
    } else {
      playOrder = fullOrder;
    }
  }

  const events: PlaybackEvent[] = [];
  const noteSpans: PlaybackNoteSpan[] = [];
  const measureStartBeats: Record<number, number> = {};
  const rawChordSpans: RawChordSpan[] = [];

  let cursorBeat = 0;
  let activeVelocity = DYNAMIC_VELOCITY.mf;
  let openTieEvent: PlaybackMelodyEvent | null = null;
  let openTiePitch: { step: number; alter: -1 | 0 | 1 } | null = null;
  let activeChordSpan: RawChordSpan | null = null;
  let explicitChordSymbol: string | null = null;
  let explicitChordMeasureIndex: number | null = null;
  let explicitChordEntryIndex: number | null = null;

  const expectedBarBeats = meterTicks(score.meter) / 4;

  for (let stepIdx = 0; stepIdx < playOrder.length; stepIdx++) {
    const mIdx = playOrder[stepIdx];
    const measure = score.measures[mIdx];
    if (!measure) continue;

    if (measureStartBeats[mIdx] === undefined) {
      measureStartBeats[mIdx] = cursorBeat;
    }

    const measureStartBeat = cursorBeat;
    const rawTicks = measure.entries.reduce((sum, e) => sum + entryTicks(e), 0);
    const measureBeats = rawTicks > 0 ? rawTicks / 4 : expectedBarBeats;

    // Emit metronome clicks for this measure (will be scaled if a fermata extends it)
    const measureClicks = buildMeasureClicks(score.meter, measureStartBeat, measureBeats, mIdx);

    if (measure.entries.length === 0) {
      events.push(...measureClicks);
      noteSpans.push({
        startBeat: cursorBeat,
        endBeat: cursorBeat + measureBeats,
        measureIndex: mIdx,
        entryIndex: -1,
        playOrderStep: stepIdx,
        activeChordSymbol: explicitChordSymbol,
        activeChordMeasureIndex: explicitChordMeasureIndex,
        activeChordEntryIndex: explicitChordEntryIndex,
        nextChordSymbol: null,
      });
      cursorBeat += measureBeats;
      if (activeChordSpan) {
        activeChordSpan.endBeat = cursorBeat;
      }
      continue;
    }

    let measureOffsetBeats = 0;
    let fermataExtraBeats = 0;

    for (let eIdx = 0; eIdx < measure.entries.length; eIdx++) {
      const entry = measure.entries[eIdx];
      const baseBeats = entryTicks(entry) / 4;
      const entryStartBeat = cursorBeat;
      const effectiveBeats = entry.fermata ? baseBeats * 1.6 : baseBeats;
      if (entry.fermata) {
        fermataExtraBeats += effectiveBeats - baseBeats;
      }

      if (entry.dynamic) {
        activeVelocity = DYNAMIC_VELOCITY[entry.dynamic];
      }

      // Always emit visual cursor event for every entry (including tied continuations & rests)
      events.push({
        kind: 'cursor',
        startBeat: entryStartBeat,
        measureIndex: mIdx,
        entryIndex: eIdx,
      });

      // Handle explicit chord symbols
      if (entry.chord) {
        const midis = chordSymbolToMidiNotes(entry.chord);
        if (midis.length > 0) {
          const cleanSym = normalizeChordSymbol(entry.chord) ?? entry.chord;
          explicitChordSymbol = cleanSym;
          explicitChordMeasureIndex = mIdx;
          explicitChordEntryIndex = eIdx;
          if (activeChordSpan) {
            activeChordSpan.endBeat = entryStartBeat;
            rawChordSpans.push(activeChordSpan);
          }
          activeChordSpan = {
            startBeat: entryStartBeat,
            endBeat: entryStartBeat + effectiveBeats,
            midis,
            symbol: cleanSym,
            measureIndex: mIdx,
            entryIndex: eIdx,
            velocity: activeVelocity,
            measureStartBeat,
            measureDurationBeats: measureBeats,
          };
        }
      }

      noteSpans.push({
        startBeat: entryStartBeat,
        endBeat: entryStartBeat + effectiveBeats,
        measureIndex: mIdx,
        entryIndex: eIdx,
        playOrderStep: stepIdx,
        activeChordSymbol: explicitChordSymbol,
        activeChordMeasureIndex: explicitChordMeasureIndex,
        activeChordEntryIndex: explicitChordEntryIndex,
        nextChordSymbol: null,
      });

      // Handle melody pitch / tie continuation / rest
      if (entry.pitch === null) {
        openTieEvent = null;
        openTiePitch = null;
      } else {
        const isTieContinuation =
          openTieEvent !== null &&
          openTiePitch !== null &&
          samePitch(openTiePitch, entry.pitch);

        if (isTieContinuation && openTieEvent) {
          // Extend the previously sounding tied note smoothly without re-articulating!
          const extraSound =
            entry.articulation === 'staccato'
              ? effectiveBeats * 0.48
              : entry.articulation === 'tenuto' || entry.tieToNext
                ? effectiveBeats * 0.98
                : effectiveBeats * 0.92;
          openTieEvent.durationBeats += extraSound;
          if (!entry.tieToNext) {
            openTieEvent = null;
            openTiePitch = null;
          }
        } else {
          // Fresh melody note attack
          let soundRatio = 0.92;
          if (entry.tieToNext) soundRatio = 1.0;
          else if (entry.articulation === 'staccato') soundRatio = 0.48;
          else if (entry.articulation === 'tenuto' || entry.fermata) soundRatio = 0.98;

          let vel = activeVelocity;
          if (entry.articulation === 'accent') vel = Math.min(1.0, vel + 0.14);
          else if (entry.articulation === 'marcato') vel = Math.min(1.0, vel + 0.18);

          const noteEvent: PlaybackMelodyEvent = {
            kind: 'melody',
            startBeat: entryStartBeat,
            durationBeats: Math.max(0.12, effectiveBeats * soundRatio),
            midi: pitchToMidi(entry.pitch),
            velocity: vel,
            measureIndex: mIdx,
            entryIndex: eIdx,
          };
          events.push(noteEvent);

          if (entry.tieToNext) {
            openTieEvent = noteEvent;
            openTiePitch = entry.pitch;
          } else {
            openTieEvent = null;
            openTiePitch = null;
          }
        }
      }

      cursorBeat += effectiveBeats;
      measureOffsetBeats += baseBeats;
      if (activeChordSpan) {
        activeChordSpan.endBeat = cursorBeat;
      }
    }

    // Close chord span cleanly at measure boundary if next measure has a new chord or song ends,
    // otherwise keep ringing across measures cleanly when no new chord appears (or re-trigger cleanly per bar!)
    if (activeChordSpan) {
      activeChordSpan.endBeat = cursorBeat;
      rawChordSpans.push(activeChordSpan);
      // Carry harmony into next measure only if next measure has no beat-1 chord (handled gracefully by repeating softly)
      const nextMIdx = playOrder[stepIdx + 1];
      const nextMeasure = nextMIdx !== undefined ? score.measures[nextMIdx] : undefined;
      const nextStartsWithChord = Boolean(nextMeasure?.entries[0]?.chord);
      if (nextMeasure && !nextStartsWithChord && nextMeasure.entries.length > 0) {
        activeChordSpan = {
          ...activeChordSpan,
          startBeat: cursorBeat,
          endBeat: cursorBeat,
          measureIndex: nextMIdx,
          entryIndex: 0,
        };
      } else {
        activeChordSpan = null;
      }
    }

    // Shift clicks gently if fermata extended the measure
    if (fermataExtraBeats === 0) {
      events.push(...measureClicks);
    } else if (measureOffsetBeats > 0) {
      const actualBarDur = cursorBeat - measureStartBeat;
      const ratio = actualBarDur / measureOffsetBeats;
      for (const click of measureClicks) {
        const rel = click.startBeat - measureStartBeat;
        events.push({
          ...click,
          startBeat: measureStartBeat + rel * ratio,
        });
      }
    }
  }

  // Back-fill `nextChordSymbol` on every noteSpan so the runner UI can preview upcoming chord changes!
  let upcomingChord: string | null = null;
  for (let i = noteSpans.length - 1; i >= 0; i--) {
    const curSym = noteSpans[i].activeChordSymbol;
    noteSpans[i].nextChordSymbol = upcomingChord;
    if (i > 0) {
      const prevSym = noteSpans[i - 1].activeChordSymbol;
      if (curSym && curSym !== prevSym) {
        upcomingChord = curSym;
      }
    }
  }

  // Realize all chord spans using the selected instrument & meter accompaniment style
  const arpeggioPattern: ArpeggioPattern = options?.arpeggioPattern ?? 'up-down';
  for (const span of rawChordSpans) {
    const realized =
      accompanimentStyle === 'arpeggio'
        ? realizeArpeggioSpan(span, instrument, score.meter, arpeggioPattern)
        : realizeAccompanimentSpan(span, instrument, score.meter);
    events.push(...realized);
  }

  // Sort deterministically by startBeat (cursor -> click -> chord -> melody at identical beat)
  const kindOrder: Record<PlaybackEvent['kind'], number> = {
    cursor: 0,
    click: 1,
    chord: 2,
    melody: 3,
  };
  events.sort((a, b) => a.startBeat - b.startBeat || kindOrder[a.kind] - kindOrder[b.kind]);

  return {
    events,
    noteSpans,
    totalBeats: cursorBeat,
    measureStartBeats,
    playOrder,
  };
}

/**
 * Samples continuous playhead state (`entryProgress` in 0..1 plus active & upcoming chords)
 * at any fractional quarter-note `beat` using O(log N) binary search for 60fps animations.
 */
export function samplePlaybackFrame(
  timeline: PlaybackTimeline,
  beat: number,
): PlaybackFrame | null {
  const spans = timeline.noteSpans;
  if (spans.length === 0) return null;

  const clampedBeat = Math.max(0, Math.min(timeline.totalBeats, beat));

  let lo = 0;
  let hi = spans.length - 1;
  let found = spans.length - 1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const span = spans[mid];
    if (clampedBeat < span.startBeat) {
      hi = mid - 1;
    } else if (clampedBeat >= span.endBeat) {
      lo = mid + 1;
    } else {
      found = mid;
      break;
    }
  }

  if (clampedBeat < spans[0].startBeat) found = 0;

  const span = spans[found];
  const dur = Math.max(1e-4, span.endBeat - span.startBeat);
  const entryProgress = Math.max(0, Math.min(1, (clampedBeat - span.startBeat) / dur));

  return {
    beat: clampedBeat,
    measureIndex: span.measureIndex,
    entryIndex: span.entryIndex,
    playOrderStep: span.playOrderStep,
    entryProgress,
    activeChordSymbol: span.activeChordSymbol,
    activeChordMeasureIndex: span.activeChordMeasureIndex,
    activeChordEntryIndex: span.activeChordEntryIndex,
    nextChordSymbol: span.nextChordSymbol,
  };
}

/**
 * Returns 1-measure count-in beats adapted to the score's meter (`1-2-3-4` for 4/4, `1-2-3` for 3/4,
 * `1-2` for 2/4, `1..6` in compound eighth steps for 6/8).
 */
export function buildCountInBeats(meter: Meter): {
  beats: CountInBeat[];
  totalBeats: number;
} {
  if (meter === '6/8') {
    const beats: CountInBeat[] = [];
    for (let i = 0; i < 6; i++) {
      beats.push({
        beatOffset: i * 0.5,
        label: i + 1,
        accented: i === 0 || i === 3,
      });
    }
    return { beats, totalBeats: 3 };
  }

  const count = meter === '3/4' ? 3 : meter === '2/4' ? 2 : 4;
  const beats: CountInBeat[] = [];
  for (let i = 0; i < count; i++) {
    beats.push({
      beatOffset: i,
      label: i + 1,
      accented: i === 0,
    });
  }
  return { beats, totalBeats: count };
}

/**
 * Returns true if at least one entry in the score already has a chord symbol attached.
 */
export function scoreHasAnyChords(score: Score): boolean {
  return score.measures.some(m => m.entries.some(e => Boolean(e.chord?.trim())));
}
