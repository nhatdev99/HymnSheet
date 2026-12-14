import type { NativeOcrBox, NativeOmrOutput } from '../../modules/hymnsheet-omr';
import { LIFT_LIST, PITCH_LIST, POSITION_LIST, RHYTHM_LIST } from './homrVocab';
import {
  canDotDuration,
  defaultAlterForStep,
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

const CHORD_REGEX = /^[A-G][#b♯♭]?(?:maj7|m7|maj|min|dim7|dim|aug|sus2|sus4|m6|m|6|7|9|add9)?(?:\/[A-G][#b♯♭]?)?$/;

function mapKernToDuration(kernToken: string): { duration: BaseDuration; dotted?: boolean } | null {
  const raw = kernToken.replace(/^(?:note|rest)_/, '');
  if (raw.includes('G')) return null; // skip grace notes
  const dotMatch = /(\.+)$/.exec(raw);
  const hasDot = Boolean(dotMatch);
  const numPart = Number(raw.replace(/\.+$/, ''));
  if (!Number.isFinite(numPart) || numPart <= 0) return { duration: 4 };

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
    if (item.ticks <= remaining) {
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

type PositionedNote = {
  measureIdx: number;
  entryIdx: number;
  xNorm: number;
};

/**
 * Converts native on-device decoded notation tokens + OCR text boxes into a valid HymnSheet Score v2.
 */
export function decodeHomrToScore(
  output: NativeOmrOutput,
  fallbackTitle = 'Bản nhạc nhận diện trên máy',
): ScanResult {
  const warnings: string[] = [];
  let key: KeySignature = { fifths: 0, mode: 'major' };
  let keyDetected = false;
  let meter: Meter = '4/4';
  let meterDetected = false;
  let anyClamped = false;
  let maxVerseCount = 1;

  // Detect optional title from top-most OCR line above first staff
  let detectedTitle = fallbackTitle;
  const firstStaffTop = output.staves[0]?.yTopNorm ?? 0.25;
  const headerTexts = output.ocrBoxes
    .filter(b => b.yCenterNorm < Math.max(0.08, firstStaffTop - 0.04) && !CHORD_REGEX.test(b.text.trim()))
    .sort((a, b) => a.yCenterNorm - b.yCenterNorm);
  if (headerTexts.length > 0 && headerTexts[0].text.length >= 3) {
    detectedTitle = headerTexts[0].text.slice(0, 100);
  }

  const measures: Measure[] = [];
  let currentEntries: Entry[] = [];
  let currentPositions: number[] = [];
  let inMeasureAccidentals = new Map<number, Accidental>();

  function flushMeasure(staffNoteCollector: PositionedNote[]) {
    if (currentEntries.length === 0) return;
    const capacity = meterTicks(meter);
    const fitted: Entry[] = [];
    const fittedPositions: number[] = [];
    let used = 0;
    let overflowed = false;

    for (let i = 0; i < currentEntries.length; i++) {
      const entry = currentEntries[i];
      const len = entryTicks(entry);
      if (used + len <= capacity) {
        fitted.push(entry);
        fittedPositions.push(currentPositions[i]);
        used += len;
      } else {
        const rem = capacity - used;
        if (rem >= 1) {
          const q = quantizeFit(rem);
          fitted.push({
            ...entry,
            duration: q.duration,
            dotted: q.dotted,
          });
          fittedPositions.push(currentPositions[i]);
          used += entryTicks(q);
        }
        overflowed = true;
      }
    }

    const mIdx = measures.length;
    if (overflowed) {
      warnings.push(`Ô nhịp ${mIdx + 1} dư phách so với nhịp ${meter}, đã tự cân chỉnh vừa khung.`);
    }
    measures.push({ entries: fitted });
    for (let eIdx = 0; eIdx < fitted.length; eIdx++) {
      if (fitted[eIdx].pitch !== null) {
        staffNoteCollector.push({
          measureIdx: mIdx,
          entryIdx: eIdx,
          xNorm: fittedPositions[eIdx],
        });
      }
    }

    currentEntries = [];
    currentPositions = [];
    inMeasureAccidentals = new Map();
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

      // Ignore secondary lower voice in grand-staff outputs
      if (posStr === 'lower' || posStr === 'lower2') continue;

      if (rhythm === 'chord') {
        skipChordNote = true;
        continue;
      }

      if (rhythm.startsWith('keySignature_') && !keyDetected) {
        const fifths = Number(rhythm.replace('keySignature_', ''));
        if (Number.isInteger(fifths) && fifths >= -7 && fifths <= 7) {
          key = { fifths, mode: 'major' };
          keyDetected = true;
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

      if (
        rhythm === 'barline' ||
        rhythm === 'doublebarline' ||
        rhythm === 'bolddoublebarline' ||
        rhythm === 'repeatStart' ||
        rhythm === 'repeatEnd' ||
        rhythm === 'repeatEndStart'
      ) {
        skipChordNote = false;
        flushMeasure(staffNotes);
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
          currentEntries.push({ pitch: null, duration: dur.duration, ...(dur.dotted ? { dotted: true } : {}) });
          currentPositions.push(tok.xNorm);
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
          alter = defaultAlterForStep(parsedPitch.step, key.fifths);
        }

        const clamped = clampPitch(parsedPitch.step, alter);
        if (clamped.clamped) anyClamped = true;

        currentEntries.push({
          pitch: clamped.pitch,
          duration: dur.duration,
          ...(dur.dotted ? { dotted: true } : {}),
        });
        currentPositions.push(tok.xNorm);
      }
    }

    flushMeasure(staffNotes);

    // Align OCR chords (above staff) and Vietnamese lyrics (below staff) by horizontal X proximity
    if (staffNotes.length > 0 && output.ocrBoxes.length > 0) {
      const prevBottom = sIdx > 0 ? output.staves[sIdx - 1].yBottomNorm : 0;
      const nextTop = sIdx + 1 < output.staves.length ? output.staves[sIdx + 1].yTopNorm : 1;
      const staffHeight = Math.max(0.05, staff.yBottomNorm - staff.yTopNorm);

      const aboveMinY = Math.max(prevBottom, staff.yTopNorm - staffHeight * 0.9);
      const belowMaxY = Math.min(nextTop, staff.yBottomNorm + staffHeight * 1.4);

      const chordCandidates: NativeOcrBox[] = output.ocrBoxes.filter(
        b => b.yCenterNorm >= aboveMinY && b.yCenterNorm < staff.yTopNorm,
      );
      for (const box of chordCandidates) {
        const tokens = box.text.split(/\s+/).filter(Boolean);
        tokens.forEach((word, idx) => {
          const clean = word.trim();
          if (!CHORD_REGEX.test(clean)) return;
          const normalized = normalizeChordSymbol(clean);
          if (!normalized) return;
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

      // Lyrics below staff: cluster into horizontal verse rows by Y
      const lyricBoxes = output.ocrBoxes
        .filter(b => b.yCenterNorm > staff.yBottomNorm && b.yCenterNorm <= belowMaxY)
        .sort((a, b) => a.yCenterNorm - b.yCenterNorm);

      const verseRows: NativeOcrBox[][] = [];
      for (const box of lyricBoxes) {
        const lastRow = verseRows[verseRows.length - 1];
        if (!lastRow || Math.abs(box.yCenterNorm - lastRow[0].yCenterNorm) > Math.max(0.018, box.heightNorm * 0.9)) {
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
          for (let i = 0; i < staffNotes.length; i++) {
            if (usedNotes.has(i)) continue;
            const d = Math.abs(staffNotes[i].xNorm - syl.x);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx !== -1) {
            usedNotes.add(bestIdx);
            const target = staffNotes[bestIdx];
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
    meter,
    key,
    pickup: false,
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
