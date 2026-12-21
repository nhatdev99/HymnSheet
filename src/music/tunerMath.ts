export type GuitarStringSpec = {
  number: 6 | 5 | 4 | 3 | 2 | 1;
  name: string;
  label: string;
  midi: number;
  freqHz: number;
};

export const STANDARD_GUITAR_STRINGS: readonly GuitarStringSpec[] = [
  { number: 6, name: 'E2', label: 'Dây 6 · Mi trầm', midi: 40, freqHz: 82.41 },
  { number: 5, name: 'A2', label: 'Dây 5 · La', midi: 45, freqHz: 110.0 },
  { number: 4, name: 'D3', label: 'Dây 4 · Rê', midi: 50, freqHz: 146.83 },
  { number: 3, name: 'G3', label: 'Dây 3 · Sol', midi: 55, freqHz: 196.0 },
  { number: 2, name: 'B3', label: 'Dây 2 · Si', midi: 59, freqHz: 246.94 },
  { number: 1, name: 'E4', label: 'Dây 1 · Mi cao', midi: 64, freqHz: 329.63 },
];

const NOTE_LETTERS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_SOLFEGE = ['Đô', 'Đô♯', 'Rê', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

export type PitchReading = {
  freqHz: number;
  midi: number;
  noteName: string;
  solfegeName: string;
  cents: number; // -50 .. +50
  inTune: boolean;
  closestGuitarString: GuitarStringSpec;
  guitarStringCents: number;
};

export function freqToMidiFloat(freqHz: number): number {
  return 69 + 12 * Math.log2(freqHz / 440);
}

export function analyzeFrequency(freqHz: number): PitchReading | null {
  if (!Number.isFinite(freqHz) || freqHz < 55 || freqHz > 1200) return null;
  const midiFloat = freqToMidiFloat(freqHz);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;

  // Find closest standard guitar string
  let closest = STANDARD_GUITAR_STRINGS[0];
  let bestDiff = Infinity;
  for (const st of STANDARD_GUITAR_STRINGS) {
    const diff = Math.abs(midiFloat - st.midi);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = st;
    }
  }
  const guitarStringCents = Math.round((midiFloat - closest.midi) * 100);

  return {
    freqHz,
    midi,
    noteName: `${NOTE_LETTERS[pc]}${octave}`,
    solfegeName: NOTE_SOLFEGE[pc],
    cents,
    inTune: Math.abs(cents) <= 5,
    closestGuitarString: closest,
    guitarStringCents,
  };
}

/**
 * Lightweight time-domain autocorrelation pitch detector (for Web Audio API & tests).
 * Detects fundamental frequency cleanly in 65 Hz .. 900 Hz (full guitar + vocal range).
 */
export function detectPitchAutocorrelation(
  buffer: Float32Array,
  sampleRate: number,
): number | null {
  const n = buffer.length;
  if (n < 512) return null;

  // RMS energy gate to reject background silence
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.012) return null;

  const minLag = Math.max(16, Math.floor(sampleRate / 900));
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / 65));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;
  const corrs = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      sum += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const c = denom > 1e-8 ? sum / denom : 0;
    corrs[lag] = c;
    if (c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestCorr < 0.72) return null;

  // Parabolic interpolation around bestLag for sub-sample precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = corrs[bestLag - 1];
    const y1 = corrs[bestLag];
    const y2 = corrs[bestLag + 1];
    const denom = 2 * (2 * y1 - y0 - y2);
    if (Math.abs(denom) > 1e-6) {
      refinedLag = bestLag + (y2 - y0) / denom;
    }
  }

  return sampleRate / refinedLag;
}
