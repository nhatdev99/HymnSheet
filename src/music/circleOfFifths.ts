export type DiatonicChordItem = {
  degree: string;
  symbol: string;
  role: string;
};

export type CircleKeyEntry = {
  fifths: number;
  majorLabel: string;
  majorShort: string;
  minorLabel: string;
  minorShort: string;
  signatureText: string;
  majorChords: DiatonicChordItem[];
  minorChords: DiatonicChordItem[];
};

const MAJOR_ROLES = ['Chủ âm', 'Bậc II', 'Bậc III', 'Hạ át', 'Át âm', 'Song song', 'Dẫn âm'];
const MINOR_ROLES = ['Chủ âm', 'Bậc II', 'Song song', 'Hạ át', 'Át âm', 'Bậc VI', 'Bậc VII'];

const MAJOR_SCALES: Record<number, string[]> = {
  0: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
  1: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  2: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'],
  3: ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#'],
  4: ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#'],
  5: ['B', 'C#', 'D#', 'E', 'F#', 'G#', 'A#'],
  6: ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#'],
  [-5]: ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C'],
  [-4]: ['Ab', 'Bb', 'C', 'Db', 'Eb', 'F', 'G'],
  [-3]: ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D'],
  [-2]: ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A'],
  [-1]: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'],
};

const MAJOR_DEGREES = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const MAJOR_QUALITIES = ['', 'm', 'm', '', '', 'm', 'dim'];
const MINOR_DEGREES = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
const MINOR_QUALITIES = ['m', 'dim', '', 'm', 'm', '', ''];

function buildCircleEntry(fifths: number): CircleKeyEntry {
  const scale = MAJOR_SCALES[fifths];
  const majorShort = scale[0];
  const minorRoot = scale[5];
  const minorShort = `${minorRoot}m`;

  const sigText =
    fifths === 0
      ? 'Không dấu hóa'
      : fifths > 0
        ? `${fifths} dấu thăng (♯)`
        : `${Math.abs(fifths)} dấu giáng (♭)`;

  const majorChords: DiatonicChordItem[] = scale.map((note, idx) => ({
    degree: MAJOR_DEGREES[idx],
    symbol: `${note}${MAJOR_QUALITIES[idx]}`,
    role: MAJOR_ROLES[idx],
  }));

  // Natural minor starts on degree 6 (index 5) of relative major
  const minorChords: DiatonicChordItem[] = Array.from({ length: 7 }, (_, i) => {
    const note = scale[(5 + i) % 7];
    return {
      degree: MINOR_DEGREES[i],
      symbol: `${note}${MINOR_QUALITIES[i]}`,
      role: MINOR_ROLES[i],
    };
  });

  return {
    fifths,
    majorLabel: `${majorShort} Trưởng`,
    majorShort,
    minorLabel: `${minorRoot} Thứ`,
    minorShort,
    signatureText: sigText,
    majorChords,
    minorChords,
  };
}

/**
 * Clockwise Circle of Fifths starting from 12 o'clock (C / Am).
 */
export const CIRCLE_OF_FIFTHS: readonly CircleKeyEntry[] = [
  0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1,
].map(buildCircleEntry);
