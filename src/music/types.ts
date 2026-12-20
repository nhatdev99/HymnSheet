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
export type ChordStyle = 'basic' | 'expressive' | 'rich';
export type ChordDensity = 'auto' | '1-per-bar' | '2-per-bar';

export const SLUR_MARKS = ['start', 'end'] as const;
export type SlurMark = (typeof SLUR_MARKS)[number];

export type TupletType = 3;

export const ARTICULATIONS = ['staccato', 'accent', 'tenuto', 'marcato'] as const;
export type Articulation = (typeof ARTICULATIONS)[number];

export const ORNAMENTS = ['trill', 'mordent', 'turn'] as const;
export type Ornament = (typeof ORNAMENTS)[number];

export const BREATH_MARKS = ['breath', 'caesura'] as const;
export type BreathMark = (typeof BREATH_MARKS)[number];

export const DYNAMIC_LEVELS = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz'] as const;
export type DynamicLevel = (typeof DYNAMIC_LEVELS)[number];

export const HAIRPIN_MARKS = ['cresc-start', 'dim-start', 'end'] as const;
export type HairpinMark = (typeof HAIRPIN_MARKS)[number];

export const BARLINE_STARTS = ['repeat-start'] as const;
export type BarlineStart = (typeof BARLINE_STARTS)[number];

export const BARLINE_ENDS = [
  'single',
  'double',
  'repeat-start',
  'repeat-end',
  'repeat-both',
  'final',
] as const;
export type BarlineEnd = (typeof BARLINE_ENDS)[number];

export const VOLTA_ENDINGS = ['1', '2', '1,2'] as const;
export type VoltaEnding = (typeof VOLTA_ENDINGS)[number];

export const NAVIGATION_MARKS = [
  'segno',
  'coda',
  'dc-al-fine',
  'dc-al-coda',
  'ds-al-fine',
  'ds-al-coda',
  'fine',
  'to-coda',
] as const;
export type NavigationMark = (typeof NAVIGATION_MARKS)[number];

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
  slur?: SlurMark;
  tuplet?: TupletType;
  articulation?: Articulation;
  fermata?: boolean;
  ornament?: Ornament;
  breathAfter?: BreathMark;
  dynamic?: DynamicLevel;
  hairpin?: HairpinMark;
  lyrics?: string[];
  chord?: string;
};

export type Measure = {
  section?: string;
  keyChange?: KeySignature;
  barlineStart?: BarlineStart;
  barlineEnd?: BarlineEnd;
  ending?: VoltaEnding;
  navigation?: NavigationMark;
  expression?: string;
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
  pinned?: boolean;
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

export type PlaybackInstrument = 'piano' | 'organ' | 'guitar';

export type PlaybackRunMode = 'page' | 'ribbon';

export type PlaybackLoopRange = {
  startMeasure: number;
  endMeasure: number;
};

export type ScanResult = {
  score: Score;
  warnings: string[];
  model?: string;
};
