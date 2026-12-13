import {
  entryTicks,
  keyTonic,
  meterTicks,
  mod,
  pitchToMidi,
} from './theory';
import type {
  ChordDensity,
  ChordStyle,
  ChordSuggestion,
  Entry,
  KeySignature,
  Meter,
  Score,
} from './types';

const SHARP_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

type ChordTemplate = {
  id: string;
  degree: string;
  reason: string;
  /** Semitone offset of chord root from key tonic */
  rootOffset: number;
  /** Quality suffix: "", "m", "7", "maj7", "m7", "dim" */
  quality: string;
  /** Optional slash bass offset from key tonic */
  bassOffset?: number;
  /** Intervals from chord root for triad tones (root, 3rd, 5th) */
  triad: readonly number[];
  /** Optional 7th / extension intervals from chord root */
  extensions?: readonly number[];
  /** Prior bias favoring clean functional harmony */
  prior: number;
  /** Role tag for transition scoring */
  role: 'T' | 'PD' | 'D' | 'SEC_V_V' | 'SEC_V_ii' | 'SEC_V_vi' | 'BORROW';
  /** Only included when style === 'rich' */
  richOnly?: boolean;
};

const MAJOR_TEMPLATES: readonly ChordTemplate[] = [
  { id: 'I', degree: 'I', reason: 'Chủ âm ổn định', rootOffset: 0, quality: '', triad: [0, 4, 7], prior: 1.4, role: 'T' },
  { id: 'ii', degree: 'ii', reason: 'Hạ át mềm mại', rootOffset: 2, quality: 'm', triad: [0, 3, 7], prior: 0.7, role: 'PD' },
  { id: 'iii', degree: 'iii', reason: 'Màu trung gian nhẹ', rootOffset: 4, quality: 'm', triad: [0, 3, 7], prior: 0.35, role: 'T' },
  { id: 'IV', degree: 'IV', reason: 'Hạ át mở rộng', rootOffset: 5, quality: '', triad: [0, 4, 7], prior: 1.2, role: 'PD' },
  { id: 'V', degree: 'V', reason: 'Át âm dẫn về chủ âm', rootOffset: 7, quality: '', triad: [0, 4, 7], prior: 1.1, role: 'D' },
  { id: 'V7', degree: 'V7', reason: 'Át 7 tạo lực hút mạnh về I', rootOffset: 7, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 1.05, role: 'D' },
  { id: 'vi', degree: 'vi', reason: 'Thứ song song giàu cảm xúc', rootOffset: 9, quality: 'm', triad: [0, 3, 7], prior: 1.0, role: 'T' },

  // Rich hymn/pop voicings & secondary dominants
  { id: 'I/3', degree: 'I/3', reason: 'Đảo bass bậc 3 nối mượt sang IV', rootOffset: 0, quality: '', bassOffset: 4, triad: [0, 4, 7], prior: 0.55, role: 'T', richOnly: true },
  { id: 'V/3', degree: 'V/3', reason: 'Bass đi liền bậc giữa I và vi', rootOffset: 7, quality: '', bassOffset: 11, triad: [0, 4, 7], prior: 0.6, role: 'D', richOnly: true },
  { id: 'I/5', degree: 'I/5', reason: 'Bass bậc 5 chuẩn bị cho kết', rootOffset: 0, quality: '', bassOffset: 7, triad: [0, 4, 7], prior: 0.45, role: 'T', richOnly: true },
  { id: 'ii7', degree: 'ii7', reason: 'Hạ át 7 êm ái dẫn sang V7', rootOffset: 2, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.65, role: 'PD', richOnly: true },
  { id: 'IVmaj7', degree: 'IVmaj7', reason: 'Hạ át màu sáng', rootOffset: 5, quality: 'maj7', triad: [0, 4, 7], extensions: [11], prior: 0.55, role: 'PD', richOnly: true },
  { id: 'V7/V', degree: 'V7/V', reason: 'Át phụ dẫn mạnh sang V', rootOffset: 2, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.25, role: 'SEC_V_V', richOnly: true },
  { id: 'V7/vi', degree: 'V7/vi', reason: 'Át phụ dẫn sang vi', rootOffset: 4, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.2, role: 'SEC_V_vi', richOnly: true },
  { id: 'V7/ii', degree: 'V7/ii', reason: 'Át phụ dẫn sang ii', rootOffset: 9, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.2, role: 'SEC_V_ii', richOnly: true },
  { id: 'iv', degree: 'iv', reason: 'Hạ át thứ vay mượn giàu sắc thái', rootOffset: 5, quality: 'm', triad: [0, 3, 7], prior: 0.15, role: 'BORROW', richOnly: true },
];

const MINOR_TEMPLATES: readonly ChordTemplate[] = [
  { id: 'i', degree: 'i', reason: 'Chủ âm thứ ổn định', rootOffset: 0, quality: 'm', triad: [0, 3, 7], prior: 1.4, role: 'T' },
  { id: 'III', degree: 'III', reason: 'Trưởng song song tươi sáng', rootOffset: 3, quality: '', triad: [0, 4, 7], prior: 0.85, role: 'T' },
  { id: 'iv', degree: 'iv', reason: 'Hạ át thứ sâu lắng', rootOffset: 5, quality: 'm', triad: [0, 3, 7], prior: 1.15, role: 'PD' },
  { id: 'V', degree: 'V', reason: 'Át âm hòa thanh dẫn về i', rootOffset: 7, quality: '', triad: [0, 4, 7], prior: 1.0, role: 'D' },
  { id: 'V7', degree: 'V7', reason: 'Át 7 dẫn mạnh về chủ âm thứ', rootOffset: 7, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 1.1, role: 'D' },
  { id: 'VI', degree: 'VI', reason: 'Bậc VI đầy đặn', rootOffset: 8, quality: '', triad: [0, 4, 7], prior: 0.95, role: 'PD' },
  { id: 'VII', degree: 'VII', reason: 'Bậc VII tự nhiên mở đường sang III', rootOffset: 10, quality: '', triad: [0, 4, 7], prior: 0.85, role: 'D' },

  // Rich minor options
  { id: 'i/3', degree: 'i/3', reason: 'Đảo bass bậc 3 mượt sang iv', rootOffset: 0, quality: 'm', bassOffset: 3, triad: [0, 3, 7], prior: 0.45, role: 'T', richOnly: true },
  { id: 'V/3', degree: 'V/3', reason: 'Bass dẫn nửa cung lên chủ âm', rootOffset: 7, quality: '', bassOffset: 11, triad: [0, 4, 7], prior: 0.5, role: 'D', richOnly: true },
  { id: 'iv7', degree: 'iv7', reason: 'Hạ át thứ 7 êm ái', rootOffset: 5, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.55, role: 'PD', richOnly: true },
  { id: 'ii°', degree: 'ii°', reason: 'Bậc ii giảm chuẩn bị cho V7', rootOffset: 2, quality: 'dim', triad: [0, 3, 6], prior: 0.3, role: 'PD', richOnly: true },
  { id: 'V7/iv', degree: 'V7/iv', reason: 'Át phụ dẫn sang iv', rootOffset: 0, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.25, role: 'SEC_V_V', richOnly: true },
];

type ResolvedCandidate = ChordTemplate & {
  symbol: string;
  rootPc: number;
  bassPc: number;
  triadPcs: Set<number>;
  extPcs: Set<number>;
};

export type ChordSlot = {
  measureIndex: number;
  entryIndex: number;
  startTick: number;
  endTick: number;
  notes: { pc: number; ticks: number; offsetInSlot: number }[];
};

export type SlotSuggestionResult = {
  measureIndex: number;
  entryIndex: number;
  best: ChordSuggestion;
  alternatives: ChordSuggestion[];
};

function buildCandidates(key: KeySignature, style: ChordStyle): ResolvedCandidate[] {
  const tonic = keyTonic(key);
  const preferFlats = key.fifths < 0;
  const rootNames = preferFlats ? FLAT_ROOTS : SHARP_ROOTS;
  const templates = key.mode === 'major' ? MAJOR_TEMPLATES : MINOR_TEMPLATES;

  return templates
    .filter(t => style === 'rich' || !t.richOnly)
    .map(t => {
      const rootPc = mod(tonic.pc + t.rootOffset, 12);
      const bassPc = t.bassOffset !== undefined ? mod(tonic.pc + t.bassOffset, 12) : rootPc;
      const rootName = rootNames[rootPc];
      const bassSuffix = t.bassOffset !== undefined ? `/${rootNames[bassPc]}` : '';
      const symbol = `${rootName}${t.quality}${bassSuffix}`;
      const triadPcs = new Set(t.triad.map(interval => mod(rootPc + interval, 12)));
      const extPcs = new Set((t.extensions ?? []).map(interval => mod(rootPc + interval, 12)));
      return { ...t, symbol, rootPc, bassPc, triadPcs, extPcs };
    });
}

function getScalePcs(key: KeySignature): Set<number> {
  const tonic = keyTonic(key).pc;
  const intervals = key.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
  return new Set(intervals.map(i => mod(tonic + i, 12)));
}

function splitPointForMeasure(meter: Meter, density: ChordDensity): number | null {
  if (density === '1-per-bar') return null;
  if (meter === '4/4') return 8; // beat 3
  if (meter === '6/8') return 6; // beat 4 (second dotted quarter)
  return null;
}

/**
 * Extracts harmonic slots (measureIndex + target entryIndex + melody notes in that window).
 */
export function buildChordSlots(score: Score, density: ChordDensity): ChordSlot[] {
  const slots: ChordSlot[] = [];
  const totalTicks = meterTicks(score.meter);
  const splitTick = splitPointForMeasure(score.meter, density);

  for (let m = 0; m < score.measures.length; m++) {
    const entries = score.measures[m].entries;
    if (entries.length === 0) continue;

    // Skip pickup bar if it's purely anacrusis (< half bar) unless it's the only measure
    const barTicks = entries.reduce((sum, e) => sum + entryTicks(e), 0);
    if (m === 0 && score.pickup && score.measures.length > 1 && barTicks < totalTicks / 2) {
      continue;
    }

    const ranges: [number, number][] =
      splitTick !== null && barTicks > splitTick
        ? [
            [0, splitTick],
            [splitTick, totalTicks],
          ]
        : [[0, totalTicks]];

    for (const [startTick, endTick] of ranges) {
      let cursor = 0;
      let anchorEntryIndex: number | null = null;
      const notes: { pc: number; ticks: number; offsetInSlot: number }[] = [];

      for (let e = 0; e < entries.length; e++) {
        const entry = entries[e];
        const dur = entryTicks(entry);
        const entryEnd = cursor + dur;

        if (entryEnd > startTick && cursor < endTick) {
          if (anchorEntryIndex === null && cursor >= startTick) {
            anchorEntryIndex = e;
          }
          if (entry.pitch) {
            const overlap = Math.min(entryEnd, endTick) - Math.max(cursor, startTick);
            notes.push({
              pc: mod(pitchToMidi(entry.pitch), 12),
              ticks: overlap,
              offsetInSlot: Math.max(0, cursor - startTick),
            });
          }
        }
        cursor = entryEnd;
      }

      if (anchorEntryIndex !== null && notes.length > 0) {
        slots.push({
          measureIndex: m,
          entryIndex: anchorEntryIndex,
          startTick,
          endTick,
          notes,
        });
      }
    }
  }

  return slots;
}

function emissionScore(candidate: ResolvedCandidate, slot: ChordSlot, scalePcs: Set<number>): number {
  let score = candidate.prior;
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const note of slot.notes) {
    const isStrongBeat = note.offsetInSlot === 0;
    const beatWeight = isStrongBeat ? 2.2 : note.offsetInSlot % 4 === 0 ? 1.4 : 1.0;
    const w = (note.ticks / 4) * beatWeight;
    totalWeight += w;

    if (candidate.triadPcs.has(note.pc)) {
      matchedWeight += w;
      score += 3.2 * w;
      // Small bonus if strong beat lands on root or 3rd
      if (isStrongBeat && note.pc === candidate.rootPc) score += 0.4;
    } else if (candidate.extPcs.has(note.pc)) {
      matchedWeight += w * 0.85;
      score += 2.2 * w;
    } else {
      // Check minor-2nd clash with any chord tone (especially harsh on strong beats)
      let clashes = false;
      for (const ct of candidate.triadPcs) {
        if (mod(note.pc - ct, 12) === 1) {
          clashes = true;
          break;
        }
      }
      if (clashes && isStrongBeat) {
        score -= 3.6 * w;
      } else if (scalePcs.has(note.pc)) {
        score -= (isStrongBeat ? 1.8 : 0.45) * w;
      } else {
        score -= 3.0 * w;
      }
    }
  }

  // Reward high chord-tone coverage
  if (totalWeight > 0) {
    score += (matchedWeight / totalWeight) * 1.5;
  }

  return score;
}

function transitionScore(prev: ResolvedCandidate, curr: ResolvedCandidate, style: ChordStyle): number {
  let score = 0;

  // Slight penalty for repeating identical chord symbol across adjacent slots
  if (prev.symbol === curr.symbol) {
    score -= 0.45;
  }

  // Secondary dominant resolution bonuses
  if (prev.role === 'SEC_V_V') {
    score += curr.id === 'V' || curr.id === 'V7' || curr.id === 'iv' ? 2.6 : -2.2;
  } else if (prev.role === 'SEC_V_ii') {
    score += curr.id === 'ii' || curr.id === 'ii7' ? 2.5 : -2.2;
  } else if (prev.role === 'SEC_V_vi') {
    score += curr.id === 'vi' ? 2.5 : -2.2;
  } else if (prev.role === 'BORROW') {
    score += curr.id === 'I' || curr.id === 'V' || curr.id === 'V7' ? 1.8 : -0.8;
  }

  // Functional harmony transitions (T -> PD -> D -> T)
  if (prev.role === 'T' && curr.role === 'PD') score += 1.2;
  if (prev.role === 'T' && curr.role === 'D') score += 0.9;
  if (prev.role === 'PD' && curr.role === 'D') score += 1.6;
  if (prev.role === 'D' && curr.role === 'T') score += 1.8;
  if (prev.role === 'PD' && curr.role === 'T') score += 0.7; // Plagal motion
  if (prev.role === 'D' && curr.role === 'PD') score -= 1.2; // Avoid clunky V -> IV/ii

  // Stepwise bass motion bonus in rich style (e.g. C -> G/B -> Am -> C/G -> F)
  if (style === 'rich') {
    const bassStep = Math.min(mod(curr.bassPc - prev.bassPc, 12), mod(prev.bassPc - curr.bassPc, 12));
    if (bassStep === 1 || bassStep === 2) {
      score += 0.75;
    }
  }

  return score;
}

function toSuggestion(candidate: ResolvedCandidate, score: number): ChordSuggestion {
  return {
    symbol: candidate.symbol,
    degree: candidate.degree,
    reason: `${candidate.degree} · ${candidate.reason}`,
    score: Math.round(score * 100) / 100,
  };
}

/**
 * Runs Viterbi decoding over all harmonic slots in the score and returns the optimal chord
 * plus top 3 alternatives for each slot.
 */
export function suggestChordsForScore(
  score: Score,
  style: ChordStyle = 'basic',
  density: ChordDensity = '1-per-bar',
): SlotSuggestionResult[] {
  const slots = buildChordSlots(score, density);
  if (slots.length === 0) return [];

  const candidates = buildCandidates(score.key, style);
  const scalePcs = getScalePcs(score.key);
  const numSlots = slots.length;
  const numCand = candidates.length;

  const emissions: number[][] = Array.from({ length: numSlots }, (_, t) =>
    candidates.map(cand => {
      let e = emissionScore(cand, slots[t], scalePcs);
      // Opening bias toward tonic
      if (t === 0 && (cand.id === 'I' || cand.id === 'i')) e += 1.4;
      // Cadence bias at final slot toward tonic, penultimate toward dominant
      if (t === numSlots - 1 && (cand.id === 'I' || cand.id === 'i')) e += 2.2;
      if (numSlots >= 2 && t === numSlots - 2 && (cand.id === 'V' || cand.id === 'V7')) e += 1.1;
      return e;
    }),
  );

  // Forward Viterbi DP
  const dp: number[][] = Array.from({ length: numSlots }, () => new Array(numCand).fill(-Infinity));
  const back: number[][] = Array.from({ length: numSlots }, () => new Array(numCand).fill(0));

  for (let c = 0; c < numCand; c++) {
    dp[0][c] = emissions[0][c];
  }

  for (let t = 1; t < numSlots; t++) {
    for (let c = 0; c < numCand; c++) {
      let bestPrev = 0;
      let bestVal = -Infinity;
      for (let p = 0; p < numCand; p++) {
        const val = dp[t - 1][p] + transitionScore(candidates[p], candidates[c], style) + emissions[t][c];
        if (val > bestVal) {
          bestVal = val;
          bestPrev = p;
        }
      }
      dp[t][c] = bestVal;
      back[t][c] = bestPrev;
    }
  }

  // Backtrack optimal path
  const bestIdx = new Array<number>(numSlots).fill(0);
  let lastBest = 0;
  for (let c = 1; c < numCand; c++) {
    if (dp[numSlots - 1][c] > dp[numSlots - 1][lastBest]) lastBest = c;
  }
  bestIdx[numSlots - 1] = lastBest;
  for (let t = numSlots - 2; t >= 0; t--) {
    bestIdx[t] = back[t + 1][bestIdx[t + 1]];
  }

  // Build Top 3 alternatives per slot contextualized by neighbors in optimal path
  return slots.map((slot, t) => {
    const scored = candidates.map((cand, idx) => {
      let localScore = emissions[t][idx];
      if (t > 0) localScore += transitionScore(candidates[bestIdx[t - 1]], cand, style);
      if (t < numSlots - 1) localScore += transitionScore(cand, candidates[bestIdx[t + 1]], style);
      if (idx === bestIdx[t]) localScore += 0.25; // Keep Viterbi optimum ranked #1
      return { cand, score: localScore };
    });

    scored.sort((a, b) => b.score - a.score);
    const unique: ChordSuggestion[] = [];
    const seen = new Set<string>();
    for (const item of scored) {
      if (seen.has(item.cand.symbol)) continue;
      seen.add(item.cand.symbol);
      unique.push(toSuggestion(item.cand, item.score));
      if (unique.length >= 3) break;
    }

    return {
      measureIndex: slot.measureIndex,
      entryIndex: slot.entryIndex,
      best: unique[0],
      alternatives: unique,
    };
  });
}

/**
 * Suggests Top 3 chords specifically for a single measure (or target entry inside that measure).
 */
export function suggestChordsForMeasure(
  score: Score,
  measureIndex: number,
  style: ChordStyle = 'basic',
  density: ChordDensity = '1-per-bar',
): ChordSuggestion[] {
  const all = suggestChordsForScore(score, style, density);
  const found = all.find(item => item.measureIndex === measureIndex);
  if (found) return found.alternatives;

  // Fallback when measure has no notes yet: return primary diatonic chords for the key
  const candidates = buildCandidates(score.key, style);
  return candidates.slice(0, 3).map(c => toSuggestion(c, c.prior));
}

/**
 * Applies suggested chords to the score.
 * By default (`overwriteExisting = false`), existing user chords are preserved!
 */
export function applySuggestedChords(
  score: Score,
  options: {
    style: ChordStyle;
    density: ChordDensity;
    overwriteExisting?: boolean;
    onlyMeasureIndex?: number;
  },
): { score: Score; appliedCount: number; skippedCount: number } {
  const { style, density, overwriteExisting = false, onlyMeasureIndex } = options;
  const suggestions = suggestChordsForScore(score, style, density);

  const byKey = new Map<string, string>();
  for (const s of suggestions) {
    if (onlyMeasureIndex !== undefined && s.measureIndex !== onlyMeasureIndex) continue;
    byKey.set(`${s.measureIndex}:${s.entryIndex}`, s.best.symbol);
  }

  let appliedCount = 0;
  let skippedCount = 0;

  const measures = score.measures.map((measure, mIdx) => {
    const isTargetMeasure = onlyMeasureIndex === undefined || onlyMeasureIndex === mIdx;
    const measureHasAnyChord = measure.entries.some(e => Boolean(e.chord));

    const entries: Entry[] = measure.entries.map((entry, eIdx) => {
      const suggested = byKey.get(`${mIdx}:${eIdx}`);
      if (!isTargetMeasure) return entry;

      if (overwriteExisting) {
        if (suggested) {
          appliedCount++;
          return { ...entry, chord: suggested };
        }
        return entry.chord ? { ...entry, chord: undefined } : entry;
      }

      // Non-destructive fill: if this measure already has a user chord and density is 1-per-bar, skip
      if (!suggested) return entry;
      if (entry.chord || (density === '1-per-bar' && measureHasAnyChord)) {
        skippedCount++;
        return entry;
      }
      appliedCount++;
      return { ...entry, chord: suggested };
    });

    return { ...measure, entries };
  });

  return {
    score: {
      ...score,
      measures,
      updatedAt: Date.now(),
    },
    appliedCount,
    skippedCount,
  };
}
