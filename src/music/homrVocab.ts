/**
 * Exact vocabulary index tables matching liebharc/homr (transformer/vocabulary.py)
 * for decoder_pytorch_model_617.
 */

const VALID_TIME_DENOMS = [1, 2, 3, 4, 6, 8, 12, 16, 32, 48] as const;
const DYNAMICS = [
  'pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff',
  'sfz', 'sffz', 'fp', 'sf', 'fz', 'rf', 'rfz', 'sfp', 'empty',
] as const;
const OCTAVE_CLEFS = ['clef_G2_8vb', 'clef_G2_8va', 'clef_F4_8vb', 'clef_F4_8va'] as const;
const OCTAVE_SHIFTS = ['octaveShift_8va', 'octaveShift_8vb'] as const;

export function buildRhythmList(): string[] {
  const rhythm: string[] = [
    'PAD', 'BOS', 'EOS', 'chord',
    'barline', 'doublebarline', 'bolddoublebarline',
    'repeatStart', 'repeatEnd', 'repeatEndStart',
    'voltaStart', 'voltaStop', 'voltaDiscontinue',
  ];

  for (let c = 3; c < 6; c++) rhythm.push(`clef_F${c}`);
  for (let c = 1; c < 6; c++) rhythm.push(`clef_C${c}`);
  for (let c = 1; c < 3; c++) rhythm.push(`clef_G${c}`);
  rhythm.push('clef_TAB5');

  for (let c = -7; c <= 7; c++) rhythm.push(`keySignature_${c}`);
  for (const d of VALID_TIME_DENOMS) rhythm.push(`timeSignature/${d}`);
  for (let c = 2; c <= 10; c++) rhythm.push(`rest_${c}m`);

  const kernBase = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 32, 64, 128];
  const grace = ['', 'G'];
  const dots = ['', '.', '..'];
  const kernValues: string[] = [];
  for (const d of kernBase) {
    for (const g of grace) {
      for (const dot of dots) {
        kernValues.push(`${d}${g}${dot}`);
      }
    }
  }
  const irregular = [7, 11, 13, 18, 20, 21, 22, 24, 26, 28, 30, 34, 36, 40, 48, 56, 96];

  for (const k of kernValues) rhythm.push(`note_${k}`);
  for (const k of irregular) rhythm.push(`note_${k}`);
  for (const k of kernValues) rhythm.push(`rest_${k}`);
  for (const k of irregular) rhythm.push(`rest_${k}`);
  for (const d of DYNAMICS) rhythm.push(`dynamic_${d}`);
  for (const c of OCTAVE_CLEFS) rhythm.push(c);
  for (const s of OCTAVE_SHIFTS) rhythm.push(s);
  rhythm.push('octaveShiftStop');

  return rhythm;
}

export function buildPitchList(): string[] {
  const pitch: string[] = ['.', '_'];
  const noteNames = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const pairs: string[] = [];
  for (let oct = 0; oct < 10; oct++) {
    for (const n of noteNames) {
      pairs.push(`${n}${oct}`);
    }
  }
  pairs.reverse();
  pitch.push(...pairs);
  return pitch;
}

export const LIFT_LIST = ['.', '_', '#', '##', 'N', 'b', 'bb'] as const;
export const POSITION_LIST = ['.', 'upper', 'upper2', 'lower', 'lower2'] as const;

export const RHYTHM_LIST = buildRhythmList();
export const PITCH_LIST = buildPitchList();

export function rhythmIdOf(token: string): number {
  return RHYTHM_LIST.indexOf(token);
}

export function pitchIdOf(token: string): number {
  return PITCH_LIST.indexOf(token);
}

export function liftIdOf(token: string): number {
  return (LIFT_LIST as readonly string[]).indexOf(token);
}
