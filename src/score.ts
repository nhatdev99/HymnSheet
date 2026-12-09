export const DURATIONS = [
  { ticks: 16, name: 'Tròn', rest: '\uE4E3' },
  { ticks: 8, name: 'Trắng', rest: '\uE4E4' },
  { ticks: 4, name: 'Đen', rest: '\uE4E5' },
  { ticks: 2, name: 'Móc đơn', rest: '\uE4E6' },
] as const;

export type Duration = typeof DURATIONS[number]['ticks'];
export type Meter = 3 | 4;
export type Entry = { pitch: number | null; duration: Duration };
export type Score = { id: string; title: string; meter: Meter; measures: Entry[][] };

export const LOWEST_PITCH = 0;
export const HIGHEST_PITCH = 12;
const PITCH_NAMES = ['Đô', 'Rê', 'Mi', 'Fa', 'Sol', 'La', 'Si'];

export function pitchName(pitch: number) {
  return PITCH_NAMES[pitch % 7] + (4 + Math.floor(pitch / 7));
}

export function measureLength(entries: Entry[]) {
  return entries.reduce((total, entry) => total + entry.duration, 0);
}

export function fitsMeasure(entries: Entry[], meter: Meter) {
  return measureLength(entries) <= meter * 4;
}

export function createScore(): Score {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    title: 'Bản nhạc mới',
    meter: 4,
    measures: [[]],
  };
}

export function readScores(value: string | null): Score[] {
  if (value === null) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || !parsed.every(validScore)) {
    throw new Error('Invalid score library');
  }
  return parsed;
}

function validScore(value: unknown): value is Score {
  if (!value || typeof value !== 'object') return false;
  const { id, title, meter, measures } = value as Partial<Score>;
  return typeof id === 'string' && typeof title === 'string'
    && (meter === 3 || meter === 4)
    && Array.isArray(measures) && measures.length > 0
    && measures.every(entries => Array.isArray(entries)
      && entries.every(validEntry) && fitsMeasure(entries, meter));
}

function validEntry(entry: unknown): entry is Entry {
  if (!entry || typeof entry !== 'object') return false;
  const { pitch, duration } = entry as Partial<Entry>;
  return DURATIONS.some(item => item.ticks === duration)
    && (pitch === null || (typeof pitch === 'number' && Number.isInteger(pitch)
      && pitch >= LOWEST_PITCH && pitch <= HIGHEST_PITCH));
}
