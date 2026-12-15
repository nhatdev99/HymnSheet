import { computeHairpinSpans } from './beaming';
import {
  effectiveKeyAtMeasure,
  entryTicks,
  getCarriedTiePitch,
  keyTonic,
  meterTicks,
  mod,
  pitchLabel,
  pitchToMidi,
  samePitch,
} from './theory';
import { normalizeChordSymbol } from './transpose';
import type {
  ChordDensity,
  ChordStyle,
  ChordSuggestion,
  DynamicLevel,
  Entry,
  KeySignature,
  Meter,
  Score,
} from './types';

const SHARP_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

type ChordEnergy = 'soft' | 'neutral' | 'strong';
type HarmonyRole = 'T' | 'PD' | 'D' | 'SEC_V_V' | 'SEC_V_ii' | 'SEC_V_vi' | 'SEC_V_IV' | 'BORROW' | 'DIM_PASS';

type ChordTemplate = {
  id: string;
  degree: string;
  reason: string;
  /** Semitone offset of chord root from local key tonic */
  rootOffset: number;
  /** Quality suffix: "", "m", "7", "maj7", "m7", "add9", "sus4", "sus2", "dim7", "9", etc. */
  quality: string;
  /** Optional slash bass offset from local key tonic */
  bassOffset?: number;
  /** Intervals from chord root for core chord tones */
  triad: readonly number[];
  /** Optional 7th / 9th / color intervals from chord root */
  extensions?: readonly number[];
  /** Prior bias favoring clean functional harmony */
  prior: number;
  /** Functional role tag for transitions */
  role: HarmonyRole;
  /** Minimum style tier required (unless triggered by chromaticTriggerOffsets) */
  tier: ChordStyle;
  /** Emotional/dynamic energy profile */
  energy: ChordEnergy;
  /** True for color/inversion variants that shine on repeated phrases */
  isColorVariant?: boolean;
  /** Chromatic pitch-class offsets (from tonic) that activate this chord even in 'basic' style */
  chromaticTriggerOffsets?: readonly number[];
};

const MAJOR_TEMPLATES: readonly ChordTemplate[] = [
  // Core basic diatonic chords
  { id: 'I', degree: 'I', reason: 'Chủ âm vững vàng', rootOffset: 0, quality: '', triad: [0, 4, 7], prior: 1.45, role: 'T', tier: 'basic', energy: 'strong' },
  { id: 'ii', degree: 'ii', reason: 'Hạ át mềm mại', rootOffset: 2, quality: 'm', triad: [0, 3, 7], prior: 0.72, role: 'PD', tier: 'basic', energy: 'neutral' },
  { id: 'iii', degree: 'iii', reason: 'Màu trung gian nhẹ', rootOffset: 4, quality: 'm', triad: [0, 3, 7], prior: 0.36, role: 'T', tier: 'basic', energy: 'soft' },
  { id: 'IV', degree: 'IV', reason: 'Hạ át mở rộng đầy đặn', rootOffset: 5, quality: '', triad: [0, 4, 7], prior: 1.25, role: 'PD', tier: 'basic', energy: 'strong' },
  { id: 'V', degree: 'V', reason: 'Át âm dẫn về chủ âm', rootOffset: 7, quality: '', triad: [0, 4, 7], prior: 1.12, role: 'D', tier: 'basic', energy: 'strong' },
  { id: 'V7', degree: 'V7', reason: 'Át 7 tạo lực hút mạnh về chủ âm', rootOffset: 7, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 1.05, role: 'D', tier: 'basic', energy: 'strong' },
  { id: 'vi', degree: 'vi', reason: 'Thứ song song giàu cảm xúc', rootOffset: 9, quality: 'm', triad: [0, 3, 7], prior: 1.02, role: 'T', tier: 'basic', energy: 'neutral' },

  // Expressive hymn / worship voicings (soft & strong dynamic matching)
  { id: 'Imaj7', degree: 'Imaj7', reason: 'Chủ âm trong sáng, êm dịu', rootOffset: 0, quality: 'maj7', triad: [0, 4, 7], extensions: [11], prior: 0.62, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'Iadd9', degree: 'Iadd9', reason: 'Chủ âm ấm áp, ngân vang', rootOffset: 0, quality: 'add9', triad: [0, 4, 7], extensions: [2], prior: 0.78, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'Isus2', degree: 'Isus2', reason: 'Chủ âm mở nhẹ nhàng', rootOffset: 0, quality: 'sus2', triad: [0, 2, 7], prior: 0.45, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'I/3', degree: 'I/3', reason: 'Đảo bass bậc 3 nối mượt sang IV', rootOffset: 0, quality: '', bassOffset: 4, triad: [0, 4, 7], prior: 0.65, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'I/5', degree: 'I/5', reason: 'Bass bậc 5 nâng đệm sang trọng', rootOffset: 0, quality: '', bassOffset: 7, triad: [0, 4, 7], prior: 0.56, role: 'T', tier: 'expressive', energy: 'neutral', isColorVariant: true },
  { id: 'V/3', degree: 'V/3', reason: 'Bass đi liền bậc giữa I và vi', rootOffset: 7, quality: '', bassOffset: 11, triad: [0, 4, 7], prior: 0.72, role: 'D', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'Vsus4', degree: 'Vsus4', reason: 'Át treo mềm dẫn sang V7', rootOffset: 7, quality: 'sus4', triad: [0, 5, 7], prior: 0.64, role: 'D', tier: 'expressive', energy: 'strong', isColorVariant: true },
  { id: 'IV/5', degree: 'IV/5', reason: 'Át âm mở đầy đặn kiểu thánh ca', rootOffset: 5, quality: '', bassOffset: 7, triad: [0, 4, 7], extensions: [2], prior: 0.72, role: 'D', tier: 'expressive', energy: 'strong', isColorVariant: true },
  { id: 'IVmaj7', degree: 'IVmaj7', reason: 'Hạ át màu sáng êm ái', rootOffset: 5, quality: 'maj7', triad: [0, 4, 7], extensions: [11], prior: 0.68, role: 'PD', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'IVadd9', degree: 'IVadd9', reason: 'Hạ át mở rộng giàu cảm xúc', rootOffset: 5, quality: 'add9', triad: [0, 4, 7], extensions: [2], prior: 0.62, role: 'PD', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'ii7', degree: 'ii7', reason: 'Hạ át 7 êm ái dẫn sang V7', rootOffset: 2, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.76, role: 'PD', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'vi7', degree: 'vi7', reason: 'Thứ song song 7 sâu lắng', rootOffset: 9, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.74, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'iii7', degree: 'iii7', reason: 'Màu trung gian mềm dịu', rootOffset: 4, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.44, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },

  // Chromatic secondary dominants & modal borrow (auto-triggered in ALL styles when melody hits chromatic note!)
  { id: 'V7/V', degree: 'V7/V', reason: 'Át phụ dẫn mạnh sang V', rootOffset: 2, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.35, role: 'SEC_V_V', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [6] },
  { id: 'V7/vi', degree: 'V7/vi', reason: 'Át phụ dẫn sâu sang vi', rootOffset: 4, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.32, role: 'SEC_V_vi', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [8] },
  { id: 'V7/ii', degree: 'V7/ii', reason: 'Át phụ dẫn mượt sang ii', rootOffset: 9, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.3, role: 'SEC_V_ii', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [1] },
  { id: 'V7/IV', degree: 'V7/IV', reason: 'Át phụ dẫn mở sang IV', rootOffset: 0, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.32, role: 'SEC_V_IV', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [10] },
  { id: 'iv', degree: 'iv', reason: 'Hạ át thứ vay mượn sâu lắng', rootOffset: 5, quality: 'm', triad: [0, 3, 7], prior: 0.28, role: 'BORROW', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [8] },

  // Rich chromatic passing dim7, 9ths & walking-bass inversions
  { id: '#ivdim7', degree: '#iv°7', reason: 'Giảm 7 dẫn bán cung lên V', rootOffset: 6, quality: 'dim7', triad: [0, 3, 6], extensions: [9], prior: 0.22, role: 'DIM_PASS', tier: 'rich', energy: 'strong' },
  { id: '#vdim7', degree: '#v°7', reason: 'Giảm 7 dẫn bán cung lên vi', rootOffset: 8, quality: 'dim7', triad: [0, 3, 6], extensions: [9], prior: 0.22, role: 'DIM_PASS', tier: 'rich', energy: 'strong' },
  { id: 'ii9', degree: 'ii9', reason: 'Hạ át 9 ấm áp, dày màu', rootOffset: 2, quality: 'm9', triad: [0, 3, 7], extensions: [10, 2], prior: 0.42, role: 'PD', tier: 'rich', energy: 'soft', isColorVariant: true },
  { id: 'vi9', degree: 'vi9', reason: 'Thứ song song 9 mềm mại', rootOffset: 9, quality: 'm9', triad: [0, 3, 7], extensions: [10, 2], prior: 0.4, role: 'T', tier: 'rich', energy: 'soft', isColorVariant: true },
  { id: 'V9', degree: 'V9', reason: 'Át 9 đầy đặn nâng cao trào', rootOffset: 7, quality: '9', triad: [0, 4, 7], extensions: [10, 2], prior: 0.46, role: 'D', tier: 'rich', energy: 'strong', isColorVariant: true },
  { id: 'IV/3', degree: 'IV/3', reason: 'Bass đảo bậc 3 bước liền mượt', rootOffset: 5, quality: '', bassOffset: 9, triad: [0, 4, 7], prior: 0.36, role: 'PD', tier: 'rich', energy: 'soft', isColorVariant: true },
  { id: 'vi/5', degree: 'vi/5', reason: 'Bass lướt xuống nối mượt sang IV', rootOffset: 9, quality: 'm', bassOffset: 4, triad: [0, 3, 7], prior: 0.36, role: 'T', tier: 'rich', energy: 'soft', isColorVariant: true },
  { id: 'bVII', degree: 'bVII', reason: 'Màu vay mượn hào sảng', rootOffset: 10, quality: '', triad: [0, 4, 7], prior: 0.24, role: 'BORROW', tier: 'rich', energy: 'strong', chromaticTriggerOffsets: [10] },
];

const MINOR_TEMPLATES: readonly ChordTemplate[] = [
  // Core basic minor diatonic chords
  { id: 'i', degree: 'i', reason: 'Chủ âm thứ sâu lắng', rootOffset: 0, quality: 'm', triad: [0, 3, 7], prior: 1.45, role: 'T', tier: 'basic', energy: 'strong' },
  { id: 'III', degree: 'III', reason: 'Trưởng song song tươi sáng', rootOffset: 3, quality: '', triad: [0, 4, 7], prior: 0.88, role: 'T', tier: 'basic', energy: 'neutral' },
  { id: 'iv', degree: 'iv', reason: 'Hạ át thứ truyền cảm', rootOffset: 5, quality: 'm', triad: [0, 3, 7], prior: 1.18, role: 'PD', tier: 'basic', energy: 'strong' },
  { id: 'V', degree: 'V', reason: 'Át âm hòa thanh dẫn về i', rootOffset: 7, quality: '', triad: [0, 4, 7], prior: 1.04, role: 'D', tier: 'basic', energy: 'strong' },
  { id: 'V7', degree: 'V7', reason: 'Át 7 dẫn mạnh về chủ âm thứ', rootOffset: 7, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 1.1, role: 'D', tier: 'basic', energy: 'strong' },
  { id: 'VI', degree: 'VI', reason: 'Bậc VI đầy đặn, trang trọng', rootOffset: 8, quality: '', triad: [0, 4, 7], prior: 0.98, role: 'PD', tier: 'basic', energy: 'strong' },
  { id: 'VII', degree: 'VII', reason: 'Bậc VII tự nhiên mở đường sang III', rootOffset: 10, quality: '', triad: [0, 4, 7], prior: 0.86, role: 'D', tier: 'basic', energy: 'neutral' },

  // Expressive minor colors
  { id: 'i7', degree: 'i7', reason: 'Chủ âm thứ 7 êm dịu', rootOffset: 0, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.68, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'iadd9', degree: 'iadd9', reason: 'Chủ âm thứ mở ấm áp', rootOffset: 0, quality: 'madd9', triad: [0, 3, 7], extensions: [2], prior: 0.56, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'i/3', degree: 'i/3', reason: 'Đảo bass bậc 3 mượt sang iv', rootOffset: 0, quality: 'm', bassOffset: 3, triad: [0, 3, 7], prior: 0.6, role: 'T', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'i/5', degree: 'i/5', reason: 'Bass bậc 5 giữ nền trầm ổn', rootOffset: 0, quality: 'm', bassOffset: 7, triad: [0, 3, 7], prior: 0.5, role: 'T', tier: 'expressive', energy: 'neutral', isColorVariant: true },
  { id: 'V/3', degree: 'V/3', reason: 'Bass dẫn nửa cung lên chủ âm', rootOffset: 7, quality: '', bassOffset: 11, triad: [0, 4, 7], prior: 0.62, role: 'D', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'Vsus4', degree: 'Vsus4', reason: 'Át treo mềm dẫn sang V7', rootOffset: 7, quality: 'sus4', triad: [0, 5, 7], prior: 0.58, role: 'D', tier: 'expressive', energy: 'strong', isColorVariant: true },
  { id: 'iv7', degree: 'iv7', reason: 'Hạ át thứ 7 êm ái', rootOffset: 5, quality: 'm7', triad: [0, 3, 7], extensions: [10], prior: 0.74, role: 'PD', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'VImaj7', degree: 'VImaj7', reason: 'Bậc VI trong sáng, mềm mại', rootOffset: 8, quality: 'maj7', triad: [0, 4, 7], extensions: [11], prior: 0.62, role: 'PD', tier: 'expressive', energy: 'soft', isColorVariant: true },
  { id: 'ii°', degree: 'ii°', reason: 'Bậc ii giảm chuẩn bị cho V7', rootOffset: 2, quality: 'dim', triad: [0, 3, 6], prior: 0.36, role: 'PD', tier: 'expressive', energy: 'strong' },

  // Chromatic triggers for minor keys
  { id: 'V7/iv', degree: 'V7/iv', reason: 'Át phụ dẫn sang iv', rootOffset: 0, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.3, role: 'SEC_V_IV', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [4] },
  { id: 'V7/V', degree: 'V7/V', reason: 'Át phụ dẫn mạnh sang V', rootOffset: 2, quality: '7', triad: [0, 4, 7], extensions: [10], prior: 0.3, role: 'SEC_V_V', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [6] },
  { id: 'IV_dorian', degree: 'IV', reason: 'Hạ át trưởng sáng màu', rootOffset: 5, quality: '', triad: [0, 4, 7], prior: 0.28, role: 'BORROW', tier: 'expressive', energy: 'strong', chromaticTriggerOffsets: [9] },

  // Rich minor extensions
  { id: 'iiø7', degree: 'iiø7', reason: 'Bán giảm 7 sang trọng dẫn sang V7', rootOffset: 2, quality: 'm7b5', triad: [0, 3, 6], extensions: [10], prior: 0.44, role: 'PD', tier: 'rich', energy: 'strong', isColorVariant: true },
  { id: 'viidim7', degree: 'vii°7', reason: 'Giảm 7 dẫn kịch tính về chủ âm', rootOffset: 11, quality: 'dim7', triad: [0, 3, 6], extensions: [9], prior: 0.28, role: 'DIM_PASS', tier: 'rich', energy: 'strong' },
  { id: 'i9', degree: 'i9', reason: 'Chủ âm thứ 9 đầy đặn, sâu lắng', rootOffset: 0, quality: 'm9', triad: [0, 3, 7], extensions: [10, 2], prior: 0.4, role: 'T', tier: 'rich', energy: 'soft', isColorVariant: true },
  { id: 'iv9', degree: 'iv9', reason: 'Hạ át thứ 9 mượt mà', rootOffset: 5, quality: 'm9', triad: [0, 3, 7], extensions: [10, 2], prior: 0.38, role: 'PD', tier: 'rich', energy: 'soft', isColorVariant: true },
];

type ResolvedCandidate = ChordTemplate & {
  symbol: string;
  rootPc: number;
  bassPc: number;
  triadPcs: Set<number>;
  extPcs: Set<number>;
  triggerPcs: Set<number>;
};

export type SlotNote = {
  pc: number;
  midi: number;
  pitchText: string;
  ticks: number;
  offsetInSlot: number;
  entryIndex: number;
  isPassing: boolean;
  isAccented: boolean;
  isFermata: boolean;
  isTiedCarry: boolean;
  isLeapTarget: boolean;
  registerNorm: number;
};

export type BeatStrength = 'bar-downbeat' | 'secondary-strong' | 'weak-beat';

export type ChordSlot = {
  measureIndex: number;
  entryIndex: number;
  startTick: number;
  endTick: number;
  key: KeySignature;
  beatStrength: BeatStrength;
  intensity: number;
  intensitySource: 'explicit' | 'inferred';
  explicitDynamic?: DynamicLevel;
  hairpinTrend: 'cresc' | 'dim' | null;
  isChorus: boolean;
  melodyAvgMidi: number;
  melodyPeakMidi: number;
  registerNorm: number;
  melodyDirection: -1 | 0 | 1;
  isPhraseStart: boolean;
  isPhraseEnd: boolean;
  isBeforeKeyChange: boolean;
  nextKey?: KeySignature;
  repeatOccurrence: number;
  measureFingerprint: string;
  existingChord?: string;
  notes: SlotNote[];
};

export type SlotSuggestionResult = {
  measureIndex: number;
  entryIndex: number;
  best: ChordSuggestion;
  alternatives: ChordSuggestion[];
};

const DYNAMIC_INTENSITY: Record<DynamicLevel, number> = {
  pp: 0.15,
  p: 0.30,
  mp: 0.45,
  mf: 0.58,
  f: 0.80,
  ff: 0.95,
  sfz: 1.0,
};

function isChorusSection(section?: string): boolean {
  if (!section) return false;
  return /(đk|điệp|chorus|refrain|cao\s*trào)/i.test(section.trim());
}

function getScalePcs(key: KeySignature): Set<number> {
  const tonic = keyTonic(key).pc;
  const intervals = key.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
  return new Set(intervals.map(i => mod(tonic + i, 12)));
}

function resolveTemplatesForKey(key: KeySignature): ResolvedCandidate[] {
  const tonic = keyTonic(key);
  const preferFlats = key.fifths < 0;
  const rootNames = preferFlats ? FLAT_ROOTS : SHARP_ROOTS;
  const templates = key.mode === 'major' ? MAJOR_TEMPLATES : MINOR_TEMPLATES;

  return templates.map(t => {
    const rootPc = mod(tonic.pc + t.rootOffset, 12);
    const bassPc = t.bassOffset !== undefined ? mod(tonic.pc + t.bassOffset, 12) : rootPc;
    const rootName = rootNames[rootPc];
    const bassSuffix = t.bassOffset !== undefined ? `/${rootNames[bassPc]}` : '';
    const symbol = `${rootName}${t.quality}${bassSuffix}`;
    const triadPcs = new Set(t.triad.map(interval => mod(rootPc + interval, 12)));
    const extPcs = new Set((t.extensions ?? []).map(interval => mod(rootPc + interval, 12)));
    const triggerPcs = new Set(
      (t.chromaticTriggerOffsets ?? []).map(offset => mod(tonic.pc + offset, 12)),
    );
    return { ...t, symbol, rootPc, bassPc, triadPcs, extPcs, triggerPcs };
  });
}

function buildCandidatesForSlot(
  slot: ChordSlot,
  style: ChordStyle,
  scalePcs: Set<number>,
): ResolvedCandidate[] {
  const all = resolveTemplatesForKey(slot.key);
  const chromaticPcs = new Set<number>();
  for (const n of slot.notes) {
    if (!scalePcs.has(n.pc) && !n.isPassing) {
      chromaticPcs.add(n.pc);
    }
  }

  const tierRank = (t: ChordStyle) => (t === 'basic' ? 0 : t === 'expressive' ? 1 : 2);
  const allowedRank = tierRank(style);

  const filtered = all.filter(cand => {
    if (tierRank(cand.tier) <= allowedRank) return true;
    // Allow chromatic secondary dominant / modal borrow in 'basic' ONLY when melody hits its trigger note
    if (cand.triggerPcs.size > 0) {
      for (const pc of chromaticPcs) {
        if (cand.triggerPcs.has(pc)) return true;
      }
    }
    return false;
  });

  // If the slot is right before a key change, ensure the dominant of the next key is available
  if (slot.isBeforeKeyChange && slot.nextKey) {
    const nextTonicPc = keyTonic(slot.nextKey).pc;
    const nextDomPc = mod(nextTonicPc + 7, 12);
    const hasNextDom = filtered.some(c => c.rootPc === nextDomPc && c.quality === '7');
    if (!hasNextDom) {
      const preferFlats = slot.nextKey.fifths < 0;
      const rootName = (preferFlats ? FLAT_ROOTS : SHARP_ROOTS)[nextDomPc];
      filtered.push({
        id: 'MOD_V7',
        degree: 'V7→',
        reason: 'Át chuyển giọng mượt sang giọng mới',
        rootOffset: mod(nextDomPc - keyTonic(slot.key).pc, 12),
        quality: '7',
        triad: [0, 4, 7],
        extensions: [10],
        prior: 0.4,
        role: 'D',
        tier: 'basic',
        energy: 'strong',
        symbol: `${rootName}7`,
        rootPc: nextDomPc,
        bassPc: nextDomPc,
        triadPcs: new Set([nextDomPc, mod(nextDomPc + 4, 12), mod(nextDomPc + 7, 12)]),
        extPcs: new Set([mod(nextDomPc + 10, 12)]),
        triggerPcs: new Set(),
      });
    }
  }

  return filtered;
}

function rangesForMeasure(meter: Meter, barTicks: number, density: ChordDensity): [number, number, BeatStrength][] {
  const totalTicks = meterTicks(meter);

  if (density === '1-per-bar') {
    return [[0, totalTicks, 'bar-downbeat']];
  }

  if (density === '2-per-bar') {
    if (meter === '4/4' && barTicks > 8) {
      return [
        [0, 8, 'bar-downbeat'],
        [8, 16, 'secondary-strong'],
      ];
    }
    if (meter === '6/8' && barTicks > 6) {
      return [
        [0, 6, 'bar-downbeat'],
        [6, 12, 'secondary-strong'],
      ];
    }
    if (meter === '3/4' && barTicks > 8) {
      return [
        [0, 8, 'bar-downbeat'],
        [8, 12, 'secondary-strong'],
      ];
    }
    if (meter === '2/4' && barTicks > 4) {
      return [
        [0, 4, 'bar-downbeat'],
        [4, 8, 'secondary-strong'],
      ];
    }
    return [[0, totalTicks, 'bar-downbeat']];
  }

  // 'auto': beat-level granularity so Viterbi can naturally choose 1, 2, 3, or 4 chords per bar!
  if (meter === '4/4') {
    return [
      [0, 4, 'bar-downbeat'],
      [4, 8, 'weak-beat'],
      [8, 12, 'secondary-strong'],
      [12, 16, 'weak-beat'],
    ];
  }
  if (meter === '3/4') {
    return [
      [0, 4, 'bar-downbeat'],
      [4, 8, 'weak-beat'],
      [8, 12, 'secondary-strong'],
    ];
  }
  if (meter === '2/4') {
    return [
      [0, 4, 'bar-downbeat'],
      [4, 8, 'secondary-strong'],
    ];
  }
  // 6/8 compound duple (2 main dotted-quarter beats)
  return [
    [0, 6, 'bar-downbeat'],
    [6, 12, 'secondary-strong'],
  ];
}

/**
 * Extracts enriched harmonic slots with dynamics, pitch register, melodic contour,
 * passing-tone detection, phrase boundaries, mid-song keyChanges, and repeated phrases.
 */
export function buildChordSlots(score: Score, density: ChordDensity): ChordSlot[] {
  const totalTicks = meterTicks(score.meter);
  const hairpins = computeHairpinSpans(score.measures);

  // 1. Collect global pitch range & linear note sequence for passing-tone / leap detection
  type FlatNote = { measureIndex: number; entryIndex: number; midi: number };
  const flatNotes: FlatNote[] = [];
  const flatIndexMap = new Map<string, number>();
  let minMidi = Infinity;
  let maxMidi = -Infinity;

  for (let m = 0; m < score.measures.length; m++) {
    const entries = score.measures[m].entries;
    for (let e = 0; e < entries.length; e++) {
      const pitch = entries[e].pitch;
      if (!pitch) continue;
      const midi = pitchToMidi(pitch);
      if (midi < minMidi) minMidi = midi;
      if (midi > maxMidi) maxMidi = midi;
      flatIndexMap.set(`${m}:${e}`, flatNotes.length);
      flatNotes.push({ measureIndex: m, entryIndex: e, midi });
    }
  }

  if (!Number.isFinite(minMidi)) {
    minMidi = 60;
    maxMidi = 72;
  }
  const midiSpan = Math.max(8, maxMidi - minMidi);
  const normalizeMidi = (midi: number) => Math.max(0, Math.min(1, (midi - minMidi) / midiSpan));

  // Helper to check hairpin trend at (measureIndex, entryIndex)
  const hairpinTrendAt = (mIdx: number, eIdx: number): 'cresc' | 'dim' | null => {
    for (const span of hairpins) {
      if (mIdx < span.startMeasure || mIdx > span.endMeasure) continue;
      if (mIdx === span.startMeasure && eIdx < span.startEntry) continue;
      if (mIdx === span.endMeasure && eIdx > span.endEntry) continue;
      return span.kind;
    }
    return null;
  };

  // 2. Track propagating dynamics, chorus sections, and repeated measure fingerprints
  let activeDynamic: DynamicLevel | undefined = undefined;
  let activeChorus = false;
  const fingerprintCount = new Map<string, number>();

  const slots: ChordSlot[] = [];

  for (let m = 0; m < score.measures.length; m++) {
    const measure = score.measures[m];
    const entries = measure.entries;
    if (entries.length === 0) continue;

    if (measure.section) {
      activeChorus = isChorusSection(measure.section);
    }

    const barTicks = entries.reduce((sum, e) => sum + entryTicks(e), 0);

    // Skip short pickup bar (anacrusis) so accompaniment enters cleanly on beat 1 of bar 1
    if (m === 0 && score.pickup && score.measures.length > 1 && barTicks < totalTicks / 2) {
      for (const e of entries) {
        if (e.dynamic) activeDynamic = e.dynamic;
      }
      continue;
    }

    const localKey = effectiveKeyAtMeasure(score, m);
    const nextMeasure = score.measures[m + 1];
    const isBeforeKeyChange = Boolean(nextMeasure?.keyChange);
    const nextKey = nextMeasure?.keyChange;
    const carriedTiePitch = getCarriedTiePitch(score.measures, m);

    // Build melodic fingerprint for repeat detection (only for bars with >= 2 pitched notes)
    const barMidis = entries.filter(e => e.pitch !== null).map(e => pitchToMidi(e.pitch!));
    const measureFingerprint =
      barMidis.length >= 2 ? `${localKey.fifths}:${localKey.mode}:${barMidis.join(',')}` : '';
    const repeatOccurrence = measureFingerprint
      ? (fingerprintCount.get(measureFingerprint) ?? 0)
      : 0;
    if (measureFingerprint) {
      fingerprintCount.set(measureFingerprint, repeatOccurrence + 1);
    }

    // Phrase boundaries
    const lastEntry = entries[entries.length - 1];
    const endsWithLongOrRest =
      lastEntry.pitch === null ||
      entryTicks(lastEntry) >= Math.max(6, totalTicks / 2) ||
      Boolean(lastEntry.fermata) ||
      Boolean(lastEntry.breathAfter);
    const barlineEndsPhrase =
      measure.barlineEnd === 'double' ||
      measure.barlineEnd === 'repeat-end' ||
      measure.barlineEnd === 'repeat-both' ||
      measure.barlineEnd === 'final';
    const nextStartsSection = Boolean(nextMeasure?.section || nextMeasure?.keyChange);
    const measureEndsPhrase =
      m === score.measures.length - 1 ||
      barlineEndsPhrase ||
      nextStartsSection ||
      endsWithLongOrRest;

    const measureStartsPhrase =
      slots.length === 0 ||
      Boolean(measure.section) ||
      Boolean(measure.keyChange) ||
      measure.barlineStart === 'repeat-start';

    const ranges = rangesForMeasure(score.meter, barTicks, density);

    // Pre-scan explicit dynamics per entry in this measure
    const entryDynamics: (DynamicLevel | undefined)[] = [];
    for (let e = 0; e < entries.length; e++) {
      if (entries[e].dynamic) activeDynamic = entries[e].dynamic;
      entryDynamics.push(activeDynamic);
    }

    const barSlotsStartIdx = slots.length;

    for (let rIdx = 0; rIdx < ranges.length; rIdx++) {
      const [startTick, endTick, beatStrength] = ranges[rIdx];
      let cursor = 0;
      let anchorEntryIndex: number | null = null;
      let existingChord: string | undefined;
      let slotDynamic: DynamicLevel | undefined;
      let slotHairpin: 'cresc' | 'dim' | null = null;
      const notes: SlotNote[] = [];

      for (let e = 0; e < entries.length; e++) {
        const entry = entries[e];
        const dur = entryTicks(entry);
        const entryEnd = cursor + dur;

        if (entryEnd > startTick && cursor < endTick) {
          if (cursor >= startTick) {
            if (anchorEntryIndex === null) {
              anchorEntryIndex = e;
            }
            if (entry.chord && !existingChord) {
              existingChord = normalizeChordSymbol(entry.chord);
            }
          }
          if (entryDynamics[e]) {
            slotDynamic = entryDynamics[e];
          }
          const hp = hairpinTrendAt(m, e);
          if (hp) slotHairpin = hp;

          if (entry.pitch) {
            const overlap = Math.min(entryEnd, endTick) - Math.max(cursor, startTick);
            const midi = pitchToMidi(entry.pitch);
            const offsetInSlot = Math.max(0, cursor - startTick);
            const flatPos = flatIndexMap.get(`${m}:${e}`);
            const prevMidi = flatPos !== undefined && flatPos > 0 ? flatNotes[flatPos - 1].midi : null;
            const nextMidi =
              flatPos !== undefined && flatPos < flatNotes.length - 1
                ? flatNotes[flatPos + 1].midi
                : null;

            const isAccented =
              entry.articulation === 'accent' ||
              entry.articulation === 'marcato' ||
              entry.dynamic === 'sfz';
            const isFermata = Boolean(entry.fermata);
            const isTiedCarry = Boolean(
              e === 0 && carriedTiePitch && samePitch(entry.pitch, carriedTiePitch),
            );
            const isLeapTarget = prevMidi !== null && midi - prevMidi >= 5;

            const isWeakMetricPos =
              cursor > 0 && (cursor % 4 !== 0 || (dur <= 2 && cursor % 8 !== 0));
            const stepwiseAround =
              prevMidi !== null &&
              nextMidi !== null &&
              Math.abs(midi - prevMidi) >= 1 &&
              Math.abs(midi - prevMidi) <= 2 &&
              Math.abs(nextMidi - midi) >= 1 &&
              Math.abs(nextMidi - midi) <= 2;
            const isPassing =
              isWeakMetricPos &&
              dur <= 2 &&
              !isAccented &&
              !isFermata &&
              !isTiedCarry &&
              stepwiseAround;

            notes.push({
              pc: mod(midi, 12),
              midi,
              pitchText: pitchLabel(entry.pitch),
              ticks: overlap,
              offsetInSlot,
              entryIndex: e,
              isPassing,
              isAccented,
              isFermata,
              isTiedCarry,
              isLeapTarget,
              registerNorm: normalizeMidi(midi),
            });
          }
        }
        cursor = entryEnd;
      }

      // Only create a slot when an entry actually starts in this beat window and has pitched sound
      if (anchorEntryIndex === null || notes.length === 0) continue;

      const avgMidi = notes.reduce((s, n) => s + n.midi, 0) / notes.length;
      const peakMidi = notes.reduce((mx, n) => Math.max(mx, n.midi), notes[0].midi);
      const regNorm = normalizeMidi(peakMidi * 0.65 + avgMidi * 0.35);

      // Dual intensity: explicit dynamic + hairpin takes top priority; otherwise infer from contour & density
      let intensity: number;
      let intensitySource: 'explicit' | 'inferred';
      if (slotDynamic !== undefined) {
        intensity = DYNAMIC_INTENSITY[slotDynamic];
        intensitySource = 'explicit';
      } else {
        // Infer natural phrasing intensity from pitch register, leaps, accents, rhythmic density, and chorus
        const slotDur = Math.max(1, endTick - startTick);
        const densityBoost = notes.length / (slotDur / 4) >= 2 ? 0.08 : notes[0].ticks >= 8 ? -0.08 : 0;
        const accentBoost = notes.some(n => n.isAccented) ? 0.14 : 0;
        const leapBoost = notes.some(n => n.isLeapTarget) ? 0.1 : 0;
        intensity = 0.28 + regNorm * 0.48 + densityBoost + accentBoost + leapBoost;
        if (activeChorus) {
          intensity = Math.max(intensity, 0.74);
        }
        intensitySource = 'inferred';
      }

      if (slotHairpin === 'cresc') intensity += 0.15;
      else if (slotHairpin === 'dim') intensity -= 0.15;
      intensity = Math.max(0.1, Math.min(1.0, intensity));

      slots.push({
        measureIndex: m,
        entryIndex: anchorEntryIndex,
        startTick,
        endTick,
        key: localKey,
        beatStrength,
        intensity,
        intensitySource,
        explicitDynamic: slotDynamic,
        hairpinTrend: slotHairpin,
        isChorus: activeChorus,
        melodyAvgMidi: avgMidi,
        melodyPeakMidi: peakMidi,
        registerNorm: regNorm,
        melodyDirection: 0,
        isPhraseStart: rIdx === 0 && measureStartsPhrase,
        isPhraseEnd: false,
        isBeforeKeyChange: false,
        nextKey: undefined,
        repeatOccurrence,
        measureFingerprint,
        existingChord,
        notes,
      });
    }

    // Mark the final slot of this measure for phrase-end & pre-keyChange cadences
    if (slots.length > barSlotsStartIdx) {
      const lastBarSlot = slots[slots.length - 1];
      if (measureEndsPhrase) lastBarSlot.isPhraseEnd = true;
      if (isBeforeKeyChange) {
        lastBarSlot.isBeforeKeyChange = true;
        lastBarSlot.nextKey = nextKey;
      }
    }
  }

  // 3. Compute melodic direction between consecutive slots for contrary-motion bass scoring
  for (let i = 1; i < slots.length; i++) {
    const delta = slots[i].melodyAvgMidi - slots[i - 1].melodyAvgMidi;
    slots[i].melodyDirection = delta >= 1.5 ? 1 : delta <= -1.5 ? -1 : 0;
  }

  return slots;
}

function emissionScore(
  candidate: ResolvedCandidate,
  slot: ChordSlot,
  scalePcs: Set<number>,
  style: ChordStyle,
  respectExistingChords: boolean,
): number {
  let score = candidate.prior;
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const note of slot.notes) {
    const isStrongBeat = note.offsetInSlot === 0;
    let beatWeight = isStrongBeat ? 2.2 : note.offsetInSlot % 4 === 0 ? 1.45 : 1.0;
    if (note.isAccented) beatWeight *= 1.45;
    if (note.isFermata) beatWeight *= 1.55;
    if (note.isLeapTarget) beatWeight *= 1.3;
    if (note.isPassing) beatWeight *= 0.45;

    const w = (note.ticks / 4) * beatWeight;
    totalWeight += w;

    const isChromatic = !scalePcs.has(note.pc);

    if (candidate.triadPcs.has(note.pc)) {
      matchedWeight += w;
      score += 3.3 * w;
      if (isStrongBeat && note.pc === candidate.rootPc) score += 0.42;
      // Extra reward when catching a chromatic note cleanly inside the triad!
      if (isChromatic) score += 2.8 * w;
    } else if (candidate.extPcs.has(note.pc)) {
      matchedWeight += w * 0.88;
      score += 2.5 * w;
      if (isChromatic) score += 2.2 * w;
    } else {
      // Check minor-2nd clash with any chord tone
      let minor2ndClash = false;
      for (const ct of candidate.triadPcs) {
        if (mod(note.pc - ct, 12) === 1 || mod(ct - note.pc, 12) === 1) {
          minor2ndClash = true;
          break;
        }
      }

      if (note.isPassing) {
        // Passing / neighbor tones on weak subdivisions receive minimal penalty
        score -= (minor2ndClash ? 0.35 : 0.12) * w;
      } else if (minor2ndClash && (isStrongBeat || note.isAccented || note.isFermata || note.registerNorm >= 0.78)) {
        score -= 4.8 * w;
      } else if (scalePcs.has(note.pc)) {
        score -= (isStrongBeat ? 1.95 : 0.55) * w;
      } else {
        score -= 3.6 * w;
      }
    }
  }

  // Reward high chord-tone coverage
  if (totalWeight > 0) {
    score += (matchedWeight / totalWeight) * 1.65;
  }

  // Dynamic / intensity matching (active mainly in expressive & rich; gentle in basic)
  const dynScale = style === 'basic' ? 0.35 : 1.0;
  if (slot.intensity <= 0.44 || slot.hairpinTrend === 'dim') {
    if (candidate.energy === 'soft') score += 0.95 * dynScale;
    else if (candidate.energy === 'strong' && candidate.id === 'V7' && !slot.isPhraseEnd) {
      score -= 0.55 * dynScale;
    }
    if (candidate.role === 'DIM_PASS') score -= 0.8 * dynScale;
  } else if (slot.intensity >= 0.72 || slot.hairpinTrend === 'cresc' || slot.isChorus) {
    if (candidate.energy === 'strong') score += 0.85 * dynScale;
    else if (candidate.energy === 'soft' && (candidate.quality === 'sus2' || candidate.quality === 'maj7')) {
      score -= 0.45 * dynScale;
    }
  }

  // Climax / high-register pitch support
  if (slot.registerNorm >= 0.78 && style !== 'basic') {
    if (candidate.id === 'IV' || candidate.id === 'IVmaj7' || candidate.id === 'IV/5' || candidate.id === 'V7' || candidate.id === 'Iadd9') {
      score += 0.42;
    }
  }

  // Pre-keyChange dominant pivot bonus
  if (slot.isBeforeKeyChange && slot.nextKey) {
    const nextDomPc = mod(keyTonic(slot.nextKey).pc + 7, 12);
    if (candidate.rootPc === nextDomPc) {
      score += 2.2;
    }
  }

  // Anchor bonus to respect user's existing chord when doing non-destructive fill
  if (respectExistingChords && slot.existingChord && candidate.symbol === slot.existingChord) {
    score += 7.5;
  }

  return score;
}

function transitionScore(
  prev: ResolvedCandidate,
  curr: ResolvedCandidate,
  prevSlot: ChordSlot,
  currSlot: ChordSlot,
  style: ChordStyle,
  density: ChordDensity,
): number {
  let score = 0;
  const sameMeasure = prevSlot.measureIndex === currSlot.measureIndex;

  const prevCoversCurr = currSlot.notes.every(
    n => n.isPassing || prev.triadPcs.has(n.pc) || prev.extPcs.has(n.pc),
  );

  if (sameMeasure) {
    if (prev.symbol === curr.symbol) {
      // Harmonic rhythm inertia: stay on the same chord inside a bar when it already fits cleanly,
      // and split smoothly whenever the melody introduces new harmonic tones!
      if (density === 'auto') {
        if (prevCoversCurr) {
          score += currSlot.beatStrength === 'weak-beat' ? 2.8 : 2.4;
        } else {
          score += currSlot.beatStrength === 'weak-beat' ? 1.55 : 0.85;
        }
      } else {
        // Explicit 2-per-bar: prefer changing chord on beat 3
        score -= 0.5;
      }
    } else {
      // Avoid gratuitous mid-bar chord churn when the active chord already fits the melody cleanly
      if (density === 'auto' && prevCoversCurr) {
        score -= currSlot.beatStrength === 'weak-beat' ? 1.5 : 0.9;
      }
      // Reward authentic cadence pairs inside a bar (e.g. Vsus4 -> V7, IV/5 -> V7, ii7 -> V7)
      if (prev.id === 'Vsus4' && (curr.id === 'V' || curr.id === 'V7')) score += 1.8;
      if (prev.id === 'IV/5' && (curr.id === 'V7' || curr.id === 'I')) score += 1.2;
    }
  } else {
    // Crossing a barline: encourage harmonic motion on beat 1 of the new measure
    if (prev.symbol === curr.symbol) {
      score -= 0.55;
    }
  }

  // Secondary dominant & passing dim7 resolution bonuses
  if (prev.role === 'SEC_V_V') {
    score += curr.id === 'V' || curr.id === 'V7' || curr.id === 'Vsus4' || curr.id === 'IV/5' ? 2.6 : -2.0;
  } else if (prev.role === 'SEC_V_ii') {
    score += curr.id === 'ii' || curr.id === 'ii7' || curr.id === 'ii9' ? 2.5 : -2.0;
  } else if (prev.role === 'SEC_V_vi') {
    score += curr.id === 'vi' || curr.id === 'vi7' || curr.id === 'vi9' ? 2.5 : -2.0;
  } else if (prev.role === 'SEC_V_IV') {
    score += curr.id === 'IV' || curr.id === 'IVmaj7' || curr.id === 'IVadd9' || curr.id === 'iv' || curr.id === 'iv7' ? 2.5 : -2.0;
  } else if (prev.role === 'DIM_PASS') {
    const upStep = mod(curr.bassPc - prev.bassPc, 12);
    score += upStep === 1 ? 2.6 : -1.8;
  } else if (prev.role === 'BORROW') {
    score += curr.id === 'I' || curr.id === 'Iadd9' || curr.id === 'V' || curr.id === 'V7' ? 1.8 : -0.7;
  }

  // Functional harmony transitions (T -> PD -> D -> T) when within same key
  const sameKey = prevSlot.key.fifths === currSlot.key.fifths && prevSlot.key.mode === currSlot.key.mode;
  if (sameKey && prev.symbol !== curr.symbol) {
    if (prev.role === 'T' && curr.role === 'PD') score += 1.2;
    if (prev.role === 'T' && curr.role === 'D') score += 0.9;
    if (prev.role === 'PD' && curr.role === 'D') score += 1.65;
    if (prev.role === 'D' && curr.role === 'T') score += 1.85;
    if (prev.role === 'PD' && curr.role === 'T') score += 0.75; // Plagal motion
    if (prev.role === 'D' && curr.role === 'PD') score -= 1.25; // Avoid clunky V -> IV/ii
  }

  // Stepwise bass line & contrary-motion scoring!
  const upBass = mod(curr.bassPc - prev.bassPc, 12);
  const downBass = mod(prev.bassPc - curr.bassPc, 12);
  const isStepUp = upBass === 1 || upBass === 2;
  const isStepDown = downBass === 1 || downBass === 2;

  if (prev.symbol !== curr.symbol && (isStepUp || isStepDown)) {
    const stepBonus = style === 'basic' ? 0.35 : style === 'expressive' ? 0.75 : 0.95;
    score += stepBonus;

    // Walking bass inside a bar (e.g. C -> G/B -> Am -> C/G) when melody moves off the previous chord
    if (sameMeasure && density === 'auto' && style !== 'basic' && !prevCoversCurr) {
      score += 0.45;
    }

    // Contrary motion between melody and bass (classic hymn voice-leading)
    if (
      (currSlot.melodyDirection === 1 && isStepDown) ||
      (currSlot.melodyDirection === -1 && isStepUp)
    ) {
      score += 0.45;
    }

    // Hairpin bass direction alignment: cresc lifts bass up, dim glides bass down
    if (currSlot.hairpinTrend === 'cresc' && isStepUp) score += 0.45;
    if (currSlot.hairpinTrend === 'dim' && isStepDown) score += 0.45;
  }

  return score;
}

function buildNaturalReason(candidate: ResolvedCandidate, slot: ChordSlot, scalePcs: Set<number>): string {
  const tags: string[] = [];

  // Highlight chromatic note match if present
  const matchedChromatic = slot.notes.find(
    n => !scalePcs.has(n.pc) && (candidate.triadPcs.has(n.pc) || candidate.extPcs.has(n.pc)),
  );
  if (matchedChromatic) {
    tags.push(`khớp nốt ${matchedChromatic.pitchText}`);
  } else if (slot.isBeforeKeyChange && slot.nextKey) {
    tags.push('dẫn chuyển giọng');
  } else if (slot.intensity <= 0.44 || slot.hairpinTrend === 'dim') {
    tags.push(slot.explicitDynamic ? `hợp đoạn nhẹ (${slot.explicitDynamic})` : 'hợp đoạn êm dịu');
  } else if (slot.intensity >= 0.72 || slot.hairpinTrend === 'cresc' || slot.isChorus) {
    tags.push(
      slot.explicitDynamic
        ? `nâng cao trào (${slot.explicitDynamic})`
        : slot.isChorus
          ? 'nâng đoạn Điệp khúc'
          : 'nâng cao trào',
    );
  } else if (slot.registerNorm >= 0.78) {
    tags.push('nâng nốt cao');
  } else if (slot.isPhraseEnd) {
    tags.push('kết câu mượt');
  }

  return tags.length > 0
    ? `${candidate.degree} · ${candidate.reason} (${tags.join(', ')})`
    : `${candidate.degree} · ${candidate.reason}`;
}

function toSuggestion(
  candidate: ResolvedCandidate,
  score: number,
  slot: ChordSlot,
  scalePcs: Set<number>,
): ChordSuggestion {
  return {
    symbol: candidate.symbol,
    degree: candidate.degree,
    reason: buildNaturalReason(candidate, slot, scalePcs),
    score: Math.round(score * 100) / 100,
  };
}

type InternalDecodeResult = {
  slots: ChordSlot[];
  rawResults: SlotSuggestionResult[];
  collapsedResults: SlotSuggestionResult[];
};

function decodeHarmony(
  score: Score,
  style: ChordStyle,
  density: ChordDensity,
  respectExistingChords: boolean,
): InternalDecodeResult {
  const slots = buildChordSlots(score, density);
  if (slots.length === 0) {
    return { slots: [], rawResults: [], collapsedResults: [] };
  }

  const numSlots = slots.length;
  const scalePerSlot = slots.map(s => getScalePcs(s.key));
  const candsPerSlot = slots.map((s, t) => buildCandidatesForSlot(s, style, scalePerSlot[t]));

  // Pre-compute emission scores for every slot and its local key candidates
  const emissions: number[][] = slots.map((slot, t) =>
    candsPerSlot[t].map(cand => {
      let e = emissionScore(cand, slot, scalePerSlot[t], style, respectExistingChords);

      // Opening tonic bias
      if (t === 0 && (cand.id === 'I' || cand.id === 'i' || cand.id === 'Iadd9' || cand.id === 'i7')) {
        e += 1.4;
      }
      // Mid-song phrase endings: gentle half-cadence or authentic-cadence pull
      if (slot.isPhraseEnd && t < numSlots - 1) {
        if (cand.id === 'V' || cand.id === 'V7' || cand.id === 'Vsus4' || cand.id === 'IV/5') {
          e += 0.65;
        } else if (cand.id === 'I' || cand.id === 'i') {
          e += 0.45;
        }
      }
      // Final cadence of the entire score
      if (t === numSlots - 1 && (cand.id === 'I' || cand.id === 'i' || cand.id === 'Iadd9')) {
        e += 2.3;
      }
      if (
        numSlots >= 2 &&
        t === numSlots - 2 &&
        slots[t].measureIndex !== slots[numSlots - 1].measureIndex &&
        (cand.id === 'V' || cand.id === 'V7' || cand.id === 'IV/5')
      ) {
        e += 1.1;
      }
      // On repeated melodic phrases: in expressive/rich, gently reward color/inversion variations
      if (slot.repeatOccurrence >= 1 && style !== 'basic' && cand.isColorVariant) {
        e += 0.55;
      }
      return e;
    }),
  );

  // Forward Viterbi DP across variable-sized local candidate sets
  const dp: number[][] = candsPerSlot.map(cands => new Array(cands.length).fill(-Infinity));
  const back: number[][] = candsPerSlot.map(cands => new Array(cands.length).fill(0));

  for (let c = 0; c < candsPerSlot[0].length; c++) {
    dp[0][c] = emissions[0][c];
  }

  for (let t = 1; t < numSlots; t++) {
    const prevCands = candsPerSlot[t - 1];
    const currCands = candsPerSlot[t];
    for (let c = 0; c < currCands.length; c++) {
      let bestPrev = 0;
      let bestVal = -Infinity;
      for (let p = 0; p < prevCands.length; p++) {
        const trans = transitionScore(prevCands[p], currCands[c], slots[t - 1], slots[t], style, density);
        const val = dp[t - 1][p] + trans + emissions[t][c];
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
  for (let c = 1; c < candsPerSlot[numSlots - 1].length; c++) {
    if (dp[numSlots - 1][c] > dp[numSlots - 1][lastBest]) lastBest = c;
  }
  bestIdx[numSlots - 1] = lastBest;
  for (let t = numSlots - 2; t >= 0; t--) {
    bestIdx[t] = back[t + 1][bestIdx[t + 1]];
  }

  // Consistency pass for repeated melodic phrases:
  // In 'basic' style, keep repeated bars identical to their first occurrence if harmony still matches cleanly
  if (style === 'basic' && !respectExistingChords) {
    const firstChoiceByFp = new Map<string, string>();
    for (let t = 0; t < numSlots; t++) {
      const fp = slots[t].measureFingerprint;
      if (!fp || slots[t].beatStrength !== 'bar-downbeat') continue;
      const chosenSym = candsPerSlot[t][bestIdx[t]].symbol;
      if (!firstChoiceByFp.has(fp)) {
        firstChoiceByFp.set(fp, chosenSym);
      } else {
        const targetSym = firstChoiceByFp.get(fp)!;
        const matchIdx = candsPerSlot[t].findIndex(c => c.symbol === targetSym);
        if (matchIdx !== -1 && emissions[t][matchIdx] >= emissions[t][bestIdx[t]] - 1.2) {
          bestIdx[t] = matchIdx;
        }
      }
    }
  }

  // Build Top 3 alternatives per beat-slot contextualized by optimal neighbors
  const rawResults: SlotSuggestionResult[] = slots.map((slot, t) => {
    const currCands = candsPerSlot[t];
    const scored = currCands.map((cand, idx) => {
      let localScore = emissions[t][idx];
      if (t > 0) {
        localScore += transitionScore(
          candsPerSlot[t - 1][bestIdx[t - 1]],
          cand,
          slots[t - 1],
          slot,
          style,
          density,
        );
      }
      if (t < numSlots - 1) {
        localScore += transitionScore(
          cand,
          candsPerSlot[t + 1][bestIdx[t + 1]],
          slot,
          slots[t + 1],
          style,
          density,
        );
      }
      if (idx === bestIdx[t]) localScore += 0.25;
      return { cand, score: localScore };
    });

    scored.sort((a, b) => b.score - a.score);
    const unique: ChordSuggestion[] = [];
    const seen = new Set<string>();
    for (const item of scored) {
      if (seen.has(item.cand.symbol)) continue;
      seen.add(item.cand.symbol);
      unique.push(toSuggestion(item.cand, item.score, slot, scalePerSlot[t]));
      if (unique.length >= 3) break;
    }

    return {
      measureIndex: slot.measureIndex,
      entryIndex: slot.entryIndex,
      best: unique[0],
      alternatives: unique,
    };
  });

  // In 'auto' mode, collapse consecutive beat-slots inside the same measure that share the exact same chord
  const collapsedResults: SlotSuggestionResult[] = [];
  for (let i = 0; i < rawResults.length; i++) {
    const curr = rawResults[i];
    const prev = collapsedResults[collapsedResults.length - 1];
    if (
      density === 'auto' &&
      prev &&
      prev.measureIndex === curr.measureIndex &&
      prev.best.symbol === curr.best.symbol
    ) {
      continue;
    }
    collapsedResults.push(curr);
  }

  return { slots, rawResults, collapsedResults };
}

/**
 * Runs dynamics- and pitch-aware Viterbi decoding over all harmonic slots in the score
 * and returns the optimal chord plus Top 3 alternatives for each slot.
 */
export function suggestChordsForScore(
  score: Score,
  style: ChordStyle = 'expressive',
  density: ChordDensity = 'auto',
  options?: { respectExistingChords?: boolean },
): SlotSuggestionResult[] {
  return decodeHarmony(score, style, density, options?.respectExistingChords ?? false).collapsedResults;
}

/**
 * Suggests Top 3 chords specifically for a measure — and if `targetEntryIndex` is provided,
 * targets the exact beat slot containing that note (supporting mid-bar beat 2/3/4 suggestions!).
 */
export function suggestChordsForMeasure(
  score: Score,
  measureIndex: number,
  style: ChordStyle = 'expressive',
  density: ChordDensity = 'auto',
  targetEntryIndex?: number | null,
): ChordSuggestion[] {
  const effectiveDensity: ChordDensity =
    targetEntryIndex !== undefined && targetEntryIndex !== null && targetEntryIndex > 0 && density === '1-per-bar'
      ? 'auto'
      : density;

  const { slots, rawResults } = decodeHarmony(score, style, effectiveDensity, true);

  if (targetEntryIndex !== undefined && targetEntryIndex !== null) {
    // Find exact slot containing targetEntryIndex inside measureIndex
    const exactIdx = slots.findIndex(
      s =>
        s.measureIndex === measureIndex &&
        (s.entryIndex === targetEntryIndex || s.notes.some(n => n.entryIndex === targetEntryIndex)),
    );
    if (exactIdx !== -1) {
      return rawResults[exactIdx].alternatives;
    }
  }

  const firstInMeasure = rawResults.find(item => item.measureIndex === measureIndex);
  if (firstInMeasure) return firstInMeasure.alternatives;

  // Fallback when measure has no notes yet: return primary diatonic chords for the local key
  const localKey = effectiveKeyAtMeasure(score, measureIndex);
  const candidates = resolveTemplatesForKey(localKey).filter(c => c.tier === 'basic');
  return candidates.slice(0, 3).map(c => ({
    symbol: c.symbol,
    degree: c.degree,
    reason: `${c.degree} · ${c.reason}`,
    score: Math.round(c.prior * 100) / 100,
  }));
}

/**
 * Returns a concise, natural Vietnamese summary of the detected intensity, register,
 * and phrase context for the active measure / selected note.
 */
export function describeMeasureHarmonyContext(
  score: Score,
  measureIndex: number,
  targetEntryIndex?: number | null,
): string {
  const useBeatSlot = targetEntryIndex !== undefined && targetEntryIndex !== null;
  const slots = buildChordSlots(score, useBeatSlot ? 'auto' : '1-per-bar');
  const slot =
    (useBeatSlot
      ? slots.find(
          s =>
            s.measureIndex === measureIndex &&
            (s.entryIndex === targetEntryIndex || s.notes.some(n => n.entryIndex === targetEntryIndex)),
        )
      : undefined) ?? slots.find(s => s.measureIndex === measureIndex);

  if (!slot) {
    return 'Chưa có nốt để phân tích cường độ & cao độ';
  }

  const parts: string[] = [];

  if (slot.explicitDynamic) {
    const label =
      slot.intensity <= 0.44
        ? `Cường độ nhẹ (${slot.explicitDynamic})`
        : slot.intensity >= 0.72
          ? `Cường độ mạnh (${slot.explicitDynamic})`
          : `Cường độ vừa (${slot.explicitDynamic})`;
    parts.push(label);
  } else if (slot.isChorus) {
    parts.push('Điệp khúc · Cao trào');
  } else if (slot.intensity <= 0.44) {
    parts.push('Sắc thái êm dịu');
  } else if (slot.intensity >= 0.72) {
    parts.push('Sắc thái mạnh mẽ');
  } else {
    parts.push('Sắc thái tự nhiên');
  }

  if (slot.hairpinTrend === 'cresc') parts.push('tăng dần');
  else if (slot.hairpinTrend === 'dim') parts.push('nhỏ dần');

  if (slot.registerNorm >= 0.76) parts.push('vùng cao');
  else if (slot.registerNorm <= 0.28) parts.push('vùng trầm');

  const beforeKeyChange = slot.isBeforeKeyChange || Boolean(score.measures[measureIndex + 1]?.keyChange);
  if (beforeKeyChange) parts.push('chuẩn bị đổi giọng');
  else if (slot.isPhraseEnd) parts.push('cuối câu');

  return parts.join(' · ');
}

/**
 * Applies suggested chords to the score.
 * By default (`overwriteExisting = false`), anchors Viterbi around existing user chords
 * so newly filled empty bars connect smoothly while preserving every user chord!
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
  const respectExisting = !overwriteExisting || onlyMeasureIndex !== undefined;
  const suggestions = suggestChordsForScore(score, style, density, {
    respectExistingChords: respectExisting,
  });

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

      // Non-destructive fill: preserve existing chords; if 1-per-bar and measure already has a chord, skip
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
