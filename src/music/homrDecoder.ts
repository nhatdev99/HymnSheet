import type { NativeOcrBox, NativeOmrOutput } from '../../modules/hymnsheet-omr';
import {
  ARTICULATION_LIST,
  LIFT_LIST,
  PITCH_LIST,
  POSITION_LIST,
  RHYTHM_LIST,
  SLUR_LIST,
} from './homrVocab';
import {
  canDotDuration,
  defaultAlterForStep,
  entryTicks,
  isLyricContinuation,
  MAX_RENDER_STEP,
  MAX_VERSES,
  meterTicks,
  MIN_RENDER_STEP,
  parsePitchString,
  samePitch,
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
  KeySignature,
  Measure,
  Meter,
  Ornament,
  Pitch,
  ScanResult,
  Score,
  TupletType,
  VoltaEnding,
} from './types';

const CHORD_CANDIDATE_REGEX =
  /^[A-G][#b♯♭]?(?:maj7|maj9|m7b5|m7|m9|m6|maj|min|dim7|dim|°7?|ø|aug|sus2|sus4|add9|m|6|7|9|11|13|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?(?:\/[A-G][#b♯♭]?)?$/;

const DYNAMIC_MAP: Record<string, DynamicLevel> = {
  pppp: 'pp',
  ppp: 'pp',
  pp: 'pp',
  p: 'p',
  mp: 'mp',
  mf: 'mf',
  f: 'f',
  ff: 'ff',
  fff: 'ff',
  sfz: 'sfz',
  sffz: 'sfz',
  sf: 'sfz',
  fz: 'sfz',
};

function mapKernToDuration(
  kernToken: string,
): { duration: BaseDuration; dotted?: boolean; tuplet?: TupletType } | null {
  const raw = kernToken.replace(/^(?:note|rest)_/, '');
  if (raw.includes('G')) return null; // skip grace notes
  const dotMatch = /(\.+)$/.exec(raw);
  const hasDot = Boolean(dotMatch);
  const numPart = Number(raw.replace(/\.+$/, ''));
  if (!Number.isFinite(numPart) || numPart <= 0) return { duration: 4 };

  // Detect triplet kern denominators (3 = half triplet, 6 = quarter triplet, 12 = eighth triplet, 24 = 16th triplet)
  if (numPart === 3) return { duration: 8, tuplet: 3 };
  if (numPart === 6) return { duration: 4, tuplet: 3 };
  if (numPart === 12) return { duration: 2, tuplet: 3 };
  if (numPart === 24) return { duration: 1, tuplet: 3 };

  let duration: BaseDuration = 4;
  if (numPart <= 1) duration = 16;
  else if (numPart <= 2) duration = 8;
  else if (numPart <= 4) duration = 4;
  else if (numPart <= 8) duration = 2;
  else duration = 1;

  return hasDot && canDotDuration(duration) ? { duration, dotted: true } : { duration };
}

function quantizeFit(remaining: number): { duration: BaseDuration; dotted?: boolean } {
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
    if (item.ticks <= remaining + 1e-4) {
      return item.dotted ? { duration: item.duration, dotted: true } : { duration: item.duration };
    }
  }
  return { duration: 1 };
}

function clampPitch(step: number, alter: Accidental): { pitch: Pitch; clamped: boolean } {
  let s = step;
  let clamped = false;
  while (s < MIN_RENDER_STEP) {
    s += 7;
    clamped = true;
  }
  while (s > MAX_RENDER_STEP) {
    s -= 7;
    clamped = true;
  }
  return { pitch: { step: s, alter }, clamped };
}

function parseArticulationToken(artStr: string): {
  articulation?: Articulation;
  fermata?: boolean;
  ornament?: Ornament;
  breathAfter?: BreathMark;
  expression?: string;
} {
  if (!artStr || artStr === '.' || artStr === '_') return {};
  const parts = artStr.split('_');
  const out: {
    articulation?: Articulation;
    fermata?: boolean;
    ornament?: Ornament;
    breathAfter?: BreathMark;
    expression?: string;
  } = {};

  if (parts.includes('fermata')) out.fermata = true;
  if (parts.includes('breathMark')) out.breathAfter = 'breath';

  if (parts.includes('accentStrong')) out.articulation = 'marcato';
  else if (parts.includes('accent')) out.articulation = 'accent';
  else if (parts.includes('staccato') || parts.includes('staccatissimo')) out.articulation = 'staccato';
  else if (parts.includes('tenuto')) out.articulation = 'tenuto';

  if (parts.includes('trill')) out.ornament = 'trill';
  else if (parts.includes('mordent')) out.ornament = 'mordent';
  else if (parts.includes('turn')) out.ornament = 'turn';

  if (artStr === 'dynamic_dolce') out.expression = 'Nhẹ nhàng';
  else if (artStr === 'dynamic_atempo') out.expression = 'a tempo';
  else if (artStr === 'dynamic_espress') out.expression = 'Truyền cảm';

  return out;
}

type PositionedNote = {
  measureIdx: number;
  entryIdx: number;
  xNorm: number;
};

type SlurTokenEvent = {
  hasStart: boolean;
  hasStop: boolean;
};

function parseSlurEvent(slurStr: string): SlurTokenEvent {
  if (!slurStr || slurStr === '.' || slurStr === '_') {
    return { hasStart: false, hasStop: false };
  }
  return {
    hasStart: slurStr.includes('slurStart'),
    hasStop: slurStr.includes('slurStop'),
  };
}

/**
 * Converts native on-device decoded notation tokens + OCR text boxes into a valid HymnSheet Score v2,
 * including ties, slurs, triplets, mid-song key changes, repeat/double barlines, voltas,
 * articulations, fermata, breath marks, dynamics, extended chords, and Vietnamese lyrics.
 */
export function decodeHomrToScore(
  output: NativeOmrOutput,
  fallbackTitle = 'Bản nhạc nhận diện trên máy',
): ScanResult {
  const warnings: string[] = [];
  let key: KeySignature = { fifths: 0, mode: 'major' };
  let activeKey: KeySignature = { fifths: 0, mode: 'major' };
  let keyDetected = false;
  let meter: Meter = '4/4';
  let meterDetected = false;
  let anyClamped = false;
  let maxVerseCount = 1;

  // Detect optional title & composer from OCR lines above first staff
  let detectedTitle = fallbackTitle;
  let detectedComposer: string | undefined;
  const firstStaffTop = output.staves[0]?.yTopNorm ?? 0.25;
  const headerTexts = output.ocrBoxes
    .filter(
      b =>
        b.yCenterNorm < Math.max(0.09, firstStaffTop - 0.03) &&
        !CHORD_CANDIDATE_REGEX.test(b.text.trim()),
    )
    .sort((a, b) => a.yCenterNorm - b.yCenterNorm);

  if (headerTexts.length > 0 && headerTexts[0].text.trim().length >= 3) {
    detectedTitle = headerTexts[0].text.trim().slice(0, 100);
    for (let i = 1; i < headerTexts.length; i++) {
      const line = headerTexts[i].text.trim();
      if (/(?:nhạc|lời|tác giả|lm\.|sáng tác|composer)/i.test(line)) {
        detectedComposer = line.slice(0, 80);
        break;
      }
    }
  }

  const measures: Measure[] = [];
  let currentEntries: Entry[] = [];
  let currentPositions: number[] = [];
  let currentSlurEvents: SlurTokenEvent[] = [];
  let inMeasureAccidentals = new Map<number, Accidental>();

  // Pending measure-level metadata carried onto the measure being built
  let pendingKeyChange: KeySignature | undefined;
  let pendingBarlineStart: BarlineStart | undefined;
  let pendingEnding: VoltaEnding | undefined;
  let pendingExpression: string | undefined;
  let pendingDynamic: DynamicLevel | undefined;
  let voltaCounter = 0;

  // Track raw slur start/stop events across the whole score so we can resolve Ties vs Slurs accurately
  type GlobalNoteEvent = {
    measureIdx: number;
    entryIdx: number;
    slurEvent: SlurTokenEvent;
  };
  const globalNoteEvents: GlobalNoteEvent[] = [];
  const staffNotesByStaff: PositionedNote[][] = [];

  function flushMeasure(
    staffNoteCollector: PositionedNote[],
    barlineEnd?: BarlineEnd,
  ) {
    if (currentEntries.length === 0) {
      // Attach barlineEnd to previous measure if barline arrived after flush
      if (barlineEnd && measures.length > 0 && !measures[measures.length - 1].barlineEnd) {
        measures[measures.length - 1].barlineEnd = barlineEnd;
      }
      return;
    }

    const capacity = meterTicks(meter);
    const fitted: Entry[] = [];
    const fittedPositions: number[] = [];
    const fittedSlurs: SlurTokenEvent[] = [];
    let used = 0;
    let overflowed = false;

    for (let i = 0; i < currentEntries.length; i++) {
      const entry = currentEntries[i];
      const len = entryTicks(entry);
      if (used + len <= capacity + 1e-4) {
        fitted.push(entry);
        fittedPositions.push(currentPositions[i]);
        fittedSlurs.push(currentSlurEvents[i]);
        used += len;
      } else {
        const rem = capacity - used;
        if (rem >= 1) {
          const q = quantizeFit(rem);
          fitted.push({
            ...entry,
            duration: q.duration,
            dotted: q.dotted,
            tuplet: undefined,
          });
          fittedPositions.push(currentPositions[i]);
          fittedSlurs.push(currentSlurEvents[i]);
          used += entryTicks(q);
        }
        overflowed = true;
      }
    }

    const mIdx = measures.length;
    if (overflowed) {
      warnings.push(`Ô nhịp ${mIdx + 1} dư phách so với nhịp ${meter}, đã tự cân chỉnh vừa khung.`);
    }

    const nextMeasure: Measure = {
      ...(pendingKeyChange ? { keyChange: pendingKeyChange } : {}),
      ...(pendingBarlineStart ? { barlineStart: pendingBarlineStart } : {}),
      ...(barlineEnd && barlineEnd !== 'single' ? { barlineEnd } : {}),
      ...(pendingEnding ? { ending: pendingEnding } : {}),
      ...(pendingExpression ? { expression: pendingExpression } : {}),
      entries: fitted,
    };
    measures.push(nextMeasure);

    for (let eIdx = 0; eIdx < fitted.length; eIdx++) {
      if (fitted[eIdx].pitch !== null) {
        staffNoteCollector.push({
          measureIdx: mIdx,
          entryIdx: eIdx,
          xNorm: fittedPositions[eIdx],
        });
        globalNoteEvents.push({
          measureIdx: mIdx,
          entryIdx: eIdx,
          slurEvent: fittedSlurs[eIdx],
        });
      }
    }

    currentEntries = [];
    currentPositions = [];
    currentSlurEvents = [];
    inMeasureAccidentals = new Map();
    pendingKeyChange = undefined;
    pendingBarlineStart = undefined;
    pendingEnding = undefined;
    pendingExpression = undefined;
  }

  for (let sIdx = 0; sIdx < output.staves.length; sIdx++) {
    const staff = output.staves[sIdx];
    const staffNotes: PositionedNote[] = [];
    let skipChordNote = false;

    for (const tok of staff.tokens) {
      const rhythm = RHYTHM_LIST[tok.rhythmId] ?? 'PAD';
      const pitchStr = PITCH_LIST[tok.pitchId] ?? '.';
      const liftStr = LIFT_LIST[tok.liftId] ?? '.';
      const posStr = POSITION_LIST[tok.positionId] ?? '.';
      const artStr =
        tok.articulationId !== undefined ? (ARTICULATION_LIST[tok.articulationId] ?? '.') : '.';
      const slurStr = SLUR_LIST[tok.slurId] ?? '.';

      // Ignore secondary lower voice in grand-staff outputs
      if (posStr === 'lower' || posStr === 'lower2') continue;

      if (rhythm === 'chord') {
        skipChordNote = true;
        continue;
      }

      if (rhythm.startsWith('keySignature_')) {
        const fifths = Number(rhythm.replace('keySignature_', ''));
        if (Number.isInteger(fifths) && fifths >= -7 && fifths <= 7) {
          if (!keyDetected) {
            key = { fifths, mode: 'major' };
            activeKey = key;
            keyDetected = true;
          } else if (fifths !== activeKey.fifths) {
            // Mid-song modulation!
            if (currentEntries.length > 0) {
              flushMeasure(staffNotes, 'double');
            }
            const nextKey: KeySignature = { fifths, mode: 'major' };
            activeKey = nextKey;
            pendingKeyChange = nextKey;
          }
        }
        continue;
      }

      if (rhythm.startsWith('timeSignature/') && !meterDetected) {
        const denom = Number(rhythm.replace('timeSignature/', ''));
        if (denom === 8) {
          meter = '6/8';
          meterDetected = true;
        } else if (denom === 4) {
          meter = '4/4';
          meterDetected = true;
        }
        continue;
      }

      if (rhythm.startsWith('dynamic_')) {
        const dynRaw = rhythm.replace('dynamic_', '');
        const mapped = DYNAMIC_MAP[dynRaw];
        if (mapped) {
          pendingDynamic = mapped;
        }
        continue;
      }

      if (rhythm === 'voltaStart') {
        voltaCounter = voltaCounter === 1 ? 2 : 1;
        pendingEnding = voltaCounter === 1 ? '1' : '2';
        continue;
      }
      if (rhythm === 'voltaStop' || rhythm === 'voltaDiscontinue') {
        continue;
      }

      if (
        rhythm === 'barline' ||
        rhythm === 'doublebarline' ||
        rhythm === 'bolddoublebarline' ||
        rhythm === 'repeatStart' ||
        rhythm === 'repeatEnd' ||
        rhythm === 'repeatEndStart'
      ) {
        skipChordNote = false;
        if (rhythm === 'repeatStart') {
          if (currentEntries.length > 0) {
            flushMeasure(staffNotes, 'single');
          }
          pendingBarlineStart = 'repeat-start';
          voltaCounter = 0;
        } else if (rhythm === 'repeatEnd') {
          flushMeasure(staffNotes, 'repeat-end');
        } else if (rhythm === 'repeatEndStart') {
          flushMeasure(staffNotes, 'repeat-both');
          voltaCounter = 0;
        } else if (rhythm === 'doublebarline') {
          flushMeasure(staffNotes, 'double');
        } else if (rhythm === 'bolddoublebarline') {
          flushMeasure(staffNotes, 'final');
        } else {
          flushMeasure(staffNotes, 'single');
        }
        continue;
      }

      if (rhythm.startsWith('rest_')) {
        skipChordNote = false;
        if (/^rest_\d+m$/.test(rhythm)) {
          flushMeasure(staffNotes);
          const wholeDur: BaseDuration = meterTicks(meter) <= 8 ? 8 : 16;
          measures.push({ entries: [{ pitch: null, duration: wholeDur }] });
          continue;
        }
        const dur = mapKernToDuration(rhythm);
        if (dur) {
          const artParsed = parseArticulationToken(artStr);
          currentEntries.push({
            pitch: null,
            duration: dur.duration,
            ...(dur.dotted ? { dotted: true } : {}),
            ...(dur.tuplet ? { tuplet: dur.tuplet } : {}),
            ...(artParsed.fermata ? { fermata: true } : {}),
            ...(artParsed.breathAfter ? { breathAfter: artParsed.breathAfter } : {}),
            ...(pendingDynamic ? { dynamic: pendingDynamic } : {}),
          });
          pendingDynamic = undefined;
          currentPositions.push(tok.xNorm);
          currentSlurEvents.push({ hasStart: false, hasStop: false });
        }
        continue;
      }

      if (rhythm.startsWith('note_')) {
        if (skipChordNote) {
          skipChordNote = false;
          continue; // Keep top melody note only
        }
        const dur = mapKernToDuration(rhythm);
        if (!dur) continue;

        const parsedPitch = parsePitchString(pitchStr);
        if (!parsedPitch) continue;

        let alter: Accidental;
        if (liftStr === '#' || liftStr === '##') {
          alter = 1;
          inMeasureAccidentals.set(parsedPitch.step, 1);
        } else if (liftStr === 'b' || liftStr === 'bb') {
          alter = -1;
          inMeasureAccidentals.set(parsedPitch.step, -1);
        } else if (liftStr === 'N') {
          alter = 0;
          inMeasureAccidentals.set(parsedPitch.step, 0);
        } else if (inMeasureAccidentals.has(parsedPitch.step)) {
          alter = inMeasureAccidentals.get(parsedPitch.step)!;
        } else {
          alter = defaultAlterForStep(parsedPitch.step, activeKey.fifths);
        }

        const clamped = clampPitch(parsedPitch.step, alter);
        if (clamped.clamped) anyClamped = true;

        const artParsed = parseArticulationToken(artStr);
        if (artParsed.expression && !pendingExpression) {
          pendingExpression = artParsed.expression;
        }

        currentEntries.push({
          pitch: clamped.pitch,
          duration: dur.duration,
          ...(dur.dotted ? { dotted: true } : {}),
          ...(dur.tuplet ? { tuplet: dur.tuplet } : {}),
          ...(artParsed.articulation ? { articulation: artParsed.articulation } : {}),
          ...(artParsed.fermata ? { fermata: true } : {}),
          ...(artParsed.ornament ? { ornament: artParsed.ornament } : {}),
          ...(artParsed.breathAfter ? { breathAfter: artParsed.breathAfter } : {}),
          ...(pendingDynamic ? { dynamic: pendingDynamic } : {}),
        });
        pendingDynamic = undefined;
        currentPositions.push(tok.xNorm);
        currentSlurEvents.push(parseSlurEvent(slurStr));
      }
    }

    flushMeasure(staffNotes);
    staffNotesByStaff.push(staffNotes);

    // Align OCR chords above this staff by horizontal X proximity
    if (staffNotes.length > 0 && output.ocrBoxes.length > 0) {
      const prevBottom = sIdx > 0 ? output.staves[sIdx - 1].yBottomNorm : 0;
      const staffHeight = Math.max(0.05, staff.yBottomNorm - staff.yTopNorm);
      const aboveMinY = Math.max(prevBottom, staff.yTopNorm - staffHeight * 0.95);

      const chordCandidates: NativeOcrBox[] = output.ocrBoxes.filter(
        b => b.yCenterNorm >= aboveMinY && b.yCenterNorm < staff.yTopNorm,
      );
      for (const box of chordCandidates) {
        const tokens = box.text.split(/\s+/).filter(Boolean);
        tokens.forEach((word, idx) => {
          const clean = word.trim();
          const normalized = normalizeChordSymbol(clean);
          if (!normalized || !CHORD_CANDIDATE_REGEX.test(normalized)) return;
          const approxX =
            tokens.length === 1
              ? box.xCenterNorm
              : box.xCenterNorm - box.widthNorm / 2 + ((idx + 0.5) * box.widthNorm) / tokens.length;
          const nearest = findNearestNote(staffNotes, approxX);
          if (nearest && !measures[nearest.measureIdx].entries[nearest.entryIdx].chord) {
            measures[nearest.measureIdx].entries[nearest.entryIdx].chord = normalized;
          }
        });
      }
    }
  }

  // Pass 1: Resolve Ties vs Slurs across the entire score (including cross-bar & cross-system!)
  let openSlurIdx: number | null = null;
  for (let i = 0; i < globalNoteEvents.length; i++) {
    const ev = globalNoteEvents[i];
    if (ev.slurEvent.hasStop && openSlurIdx !== null) {
      const startEv = globalNoteEvents[openSlurIdx];
      const startEntry = measures[startEv.measureIdx]?.entries[startEv.entryIdx];
      const endEntry = measures[ev.measureIdx]?.entries[ev.entryIdx];
      if (startEntry?.pitch && endEntry?.pitch) {
        const isAdjacent = i === openSlurIdx + 1;
        if (isAdjacent && samePitch(startEntry.pitch, endEntry.pitch)) {
          startEntry.tieToNext = true;
        } else {
          startEntry.slur = 'start';
          endEntry.slur = 'end';
        }
      }
      openSlurIdx = null;
    }
    if (ev.slurEvent.hasStart) {
      openSlurIdx = i;
    }
  }

  // Pass 2: Align Vietnamese lyrics per staff using exact note xNorm, skipping tied & slur continuations
  if (output.ocrBoxes.length > 0) {
    for (let sIdx = 0; sIdx < output.staves.length; sIdx++) {
      const staff = output.staves[sIdx];
      const staffNotes = staffNotesByStaff[sIdx] ?? [];
      if (staffNotes.length === 0) continue;

      const nextTop = sIdx + 1 < output.staves.length ? output.staves[sIdx + 1].yTopNorm : 1;
      const staffHeight = Math.max(0.05, staff.yBottomNorm - staff.yTopNorm);
      const belowMaxY = Math.min(nextTop, staff.yBottomNorm + staffHeight * 1.45);

      const lyricBoxes = output.ocrBoxes
        .filter(b => b.yCenterNorm > staff.yBottomNorm && b.yCenterNorm <= belowMaxY)
        .sort((a, b) => a.yCenterNorm - b.yCenterNorm);

      const eligibleNotes = staffNotes.filter(
        n => !isLyricContinuation(measures, n.measureIdx, n.entryIdx),
      );
      if (eligibleNotes.length === 0 || lyricBoxes.length === 0) continue;

      const verseRows: NativeOcrBox[][] = [];
      for (const box of lyricBoxes) {
        const lastRow = verseRows[verseRows.length - 1];
        if (
          !lastRow ||
          Math.abs(box.yCenterNorm - lastRow[0].yCenterNorm) >
            Math.max(0.018, box.heightNorm * 0.9)
        ) {
          if (verseRows.length < MAX_VERSES) {
            verseRows.push([box]);
          }
        } else {
          lastRow.push(box);
        }
      }

      if (verseRows.length > maxVerseCount) maxVerseCount = verseRows.length;

      verseRows.forEach((row, vIdx) => {
        row.sort((a, b) => a.xCenterNorm - b.xCenterNorm);
        const syllables: { text: string; x: number }[] = [];
        for (const box of row) {
          const words = box.text
            .replace(/^\d+[.)]\s*/, '')
            .split(/\s+/)
            .filter(Boolean);
          words.forEach((w, idx) => {
            const approxX =
              words.length === 1
                ? box.xCenterNorm
                : box.xCenterNorm - box.widthNorm / 2 + ((idx + 0.5) * box.widthNorm) / words.length;
            syllables.push({ text: w, x: approxX });
          });
        }

        const usedNotes = new Set<number>();
        for (const syl of syllables) {
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let i = 0; i < eligibleNotes.length; i++) {
            if (usedNotes.has(i)) continue;
            const d = Math.abs(eligibleNotes[i].xNorm - syl.x);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx !== -1) {
            usedNotes.add(bestIdx);
            const target = eligibleNotes[bestIdx];
            const entry = measures[target.measureIdx].entries[target.entryIdx];
            const nextLyrics = Array.from(
              { length: Math.max(maxVerseCount, vIdx + 1) },
              (_, k) => (k === vIdx ? syl.text : entry.lyrics?.[k] ?? ''),
            );
            entry.lyrics = nextLyrics;
          }
        }
      });
    }
  }

  // Auto-detect pickup bar if measure 1 has fewer ticks than meter and there are multiple measures
  const firstTicks = measures[0]
    ? measures[0].entries.reduce((sum, e) => sum + entryTicks(e), 0)
    : 0;
  const detectedPickup =
    measures.length > 1 && firstTicks > 0 && firstTicks < meterTicks(meter) - 0.5;

  if (anyClamped) {
    warnings.push('Một vài nốt nằm quá xa khuông khóa Sol đã được tự động chỉnh về vùng hiển thị.');
  }
  if (measures.length === 0) {
    measures.push({ entries: [] });
    warnings.push('Chưa nhận diện được ô nhịp nào rõ ràng. Hãy thử ảnh chụp thẳng, sắc nét và đủ sáng hơn.');
  }

  const score: Score = {
    version: 2,
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    title: detectedTitle,
    ...(detectedComposer ? { composer: detectedComposer } : {}),
    meter,
    key,
    pickup: detectedPickup,
    verseCount: Math.min(MAX_VERSES, maxVerseCount),
    measures,
    updatedAt: Date.now(),
  };

  return { score, warnings };
}

function findNearestNote(notes: PositionedNote[], xNorm: number): PositionedNote | null {
  let best: PositionedNote | null = null;
  let bestDist = Infinity;
  for (const n of notes) {
    const d = Math.abs(n.xNorm - xNorm);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}
