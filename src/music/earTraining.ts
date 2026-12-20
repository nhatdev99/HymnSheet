export type EarGameMode = 'note' | 'chord' | 'interval';
export type EarDifficulty = 'basic' | 'advanced';

export type EarOption = {
  id: string;
  label: string;
  sublabel?: string;
};

export type EarQuestion = {
  id: string;
  mode: EarGameMode;
  prompt: string;
  /** MIDI notes to play. For 'note': [midi]; for 'chord': chord midis; for 'interval': [root, target] */
  midis: number[];
  answerId: string;
  options: EarOption[];
};

const NOTE_NAMES_SOLFEGE = [
  'Đô',
  'Đô♯',
  'Rê',
  'Mi♭',
  'Mi',
  'Fa',
  'Fa♯',
  'Sol',
  'La♭',
  'La',
  'Si♭',
  'Si',
];

const NOTE_NAMES_LETTER = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

const NATURAL_PCS = [0, 2, 4, 5, 7, 9, 11];
const ALL_PCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const CHORD_TYPES: readonly { id: string; label: string; sublabel: string; intervals: number[] }[] = [
  { id: 'major', label: 'Trưởng', sublabel: 'Sáng, vui tươi', intervals: [0, 4, 7] },
  { id: 'minor', label: 'Thứ', sublabel: 'Êm dịu, trầm lắng', intervals: [0, 3, 7] },
  { id: 'dom7', label: 'Bảy (7)', sublabel: 'Căng, hút về chủ âm', intervals: [0, 4, 7, 10] },
  { id: 'dim', label: 'Giảm (dim)', sublabel: 'Kịch tính, thu hẹp', intervals: [0, 3, 6] },
];

const INTERVAL_TYPES: readonly { id: string; label: string; sublabel: string; semitones: number }[] = [
  { id: 'm2', label: 'Quãng 2 trưởng', sublabel: '1 cung', semitones: 2 },
  { id: 'M3', label: 'Quãng 3 trưởng', sublabel: '2 cung', semitones: 4 },
  { id: 'P4', label: 'Quãng 4 đúng', sublabel: '2,5 cung', semitones: 5 },
  { id: 'P5', label: 'Quãng 5 đúng', sublabel: '3,5 cung', semitones: 7 },
  { id: 'M6', label: 'Quãng 6 trưởng', sublabel: '4,5 cung', semitones: 9 },
  { id: 'P8', label: 'Quãng 8 đúng', sublabel: '1 quãng tám', semitones: 12 },
];

function pickRandom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function generateEarQuestion(
  mode: EarGameMode,
  difficulty: EarDifficulty = 'basic',
  rng: () => number = Math.random,
): EarQuestion {
  const qId = `q_${Date.now()}_${Math.floor(rng() * 10000)}`;

  if (mode === 'note') {
    const pool = difficulty === 'basic' ? NATURAL_PCS : ALL_PCS;
    const targetPc = pickRandom(pool, rng);
    const midi = 60 + targetPc; // C4..B4
    const distractors = shuffle(
      pool.filter(pc => pc !== targetPc),
      rng,
    ).slice(0, 3);
    const options = shuffle([targetPc, ...distractors], rng).map(pc => ({
      id: String(pc),
      label: NOTE_NAMES_SOLFEGE[pc],
      sublabel: NOTE_NAMES_LETTER[pc],
    }));
    return {
      id: qId,
      mode,
      prompt: 'Nghe tiếng đàn và chọn đúng tên nốt nhạc',
      midis: [midi],
      answerId: String(targetPc),
      options,
    };
  }

  if (mode === 'chord') {
    const rootMidi = 55 + Math.floor(rng() * 12); // G3..F#4
    const target = pickRandom(CHORD_TYPES, rng);
    const midis = [rootMidi - 12, ...target.intervals.map(semi => rootMidi + semi)];
    const options = CHORD_TYPES.map(t => ({
      id: t.id,
      label: t.label,
      sublabel: t.sublabel,
    }));
    return {
      id: qId,
      mode,
      prompt: 'Nghe hợp âm và đoán loại hòa âm',
      midis,
      answerId: target.id,
      options,
    };
  }

  // interval
  const rootMidi = 57 + Math.floor(rng() * 10); // A3..F#4
  const target = pickRandom(INTERVAL_TYPES, rng);
  const distractors = shuffle(
    INTERVAL_TYPES.filter(it => it.id !== target.id),
    rng,
  ).slice(0, 3);
  const options = shuffle([target, ...distractors], rng).map(it => ({
    id: it.id,
    label: it.label,
    sublabel: it.sublabel,
  }));
  return {
    id: qId,
    mode,
    prompt: 'Nghe hai nốt nối tiếp và đoán đúng quãng nhạc',
    midis: [rootMidi, rootMidi + target.semitones],
    answerId: target.id,
    options,
  };
}
