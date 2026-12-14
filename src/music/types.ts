export const DURATIONS = [
  { ticks: 16, name: 'Tròn', short: '1', rest: '\uE4E3', dottable: false },
  { ticks: 8, name: 'Trắng', short: '1/2', rest: '\uE4E4', dottable: true },
  { ticks: 4, name: 'Đen', short: '1/4', rest: '\uE4E5', dottable: true },
  { ticks: 2, name: 'Móc đơn', short: '1/8', rest: '\uE4E6', dottable: true },
  { ticks: 1, name: 'Móc kép', short: '1/16', rest: '\uE4E7', dottable: false },
] as const;

export type BaseDuration = (typeof DURATIONS)[number]['ticks'];
export type Duration = BaseDuration;

export const METERS = ['2/4', '3/4', '4/4', '6/8'] as const;
export type Meter = (typeof METERS)[number];

export type Accidental = -1 | 0 | 1;
export type Mode = 'major' | 'minor';
export type ChordStyle = 'basic' | 'rich';
export type ChordDensity = '1-per-bar' | '2-per-bar';

export type KeySignature = {
  /** Position on the circle of fifths: -7..+7 */
  fifths: number;
  mode: Mode;
};

export type Pitch = {
  /** Diatonic step relative to C4 = 0 (e.g. G3 = -3, C4 = 0, C6 = 14) */
  step: number;
  /** Sounding alteration: -1 (flat), 0 (natural), +1 (sharp) */
  alter: Accidental;
};

export type Entry = {
  pitch: Pitch | null;
  duration: BaseDuration;
  dotted?: boolean;
  tieToNext?: boolean;
  lyrics?: string[];
  chord?: string;
};

export type Measure = {
  section?: string;
  entries: Entry[];
};

export type Score = {
  version: 2;
  id: string;
  title: string;
  composer?: string;
  tempo?: string;
  meter: Meter;
  key: KeySignature;
  pickup?: boolean;
  verseCount: number;
  measures: Measure[];
  updatedAt?: number;
};

export type ChordSuggestion = {
  symbol: string;
  degree: string;
  reason: string;
  score: number;
};

export type ScanResult = {
  score: Score;
  warnings: string[];
  model?: string;
};
