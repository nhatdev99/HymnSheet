/**
 * Exact vocabulary index tables matching liebharc/homr (transformer/vocabulary.py)
 * for decoder_pytorch_model_617.
 */

const VALID_TIME_DENOMS = [1, 2, 3, 4, 6, 8, 12, 16, 32, 48] as const;
const DYNAMICS = [
  'pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff',
  'sfz', 'sffz', 'fp', 'sf', 'fz', 'rf', 'rfz', 'sfp', 'empty',
] as const;
const DYNAMICS_MODIFIER = [
  'piu', 'dolce', 'poco', 'espress', 'subito', 'atempo', 'leggiero', 'pocopiu', 'sempre',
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

export function buildSlurList(): string[] {
  const slurs = ['slurStart_slurStop', 'slurStart', 'slurStop'];
  const beams = ['beamStart', 'beamContinue', 'beamStop'];
  const out: string[] = ['.', '_', ...slurs];
  for (const beam of beams) {
    out.push(beam);
    for (const s of slurs) {
      out.push(`${beam}_${s}`);
    }
  }
  return out;
}

export function buildArticulationList(): string[] {
  const articulationsLieder = [
    'accent',
    'accent_accentStrong',
    'accent_arpeggiate',
    'accent_arpeggiate_fermata',
    'accent_arpeggiate_staccato',
    'accent_arpeggiate_tenuto',
    'accent_breathMark',
    'accent_breathMark_fermata',
    'accent_fermata',
    'accent_fermata_tremolo',
    'accent_staccatissimo',
    'accent_staccato',
    'accent_staccato_tenuto',
    'accent_staccato_tremolo',
    'accent_staccato_trill',
    'accent_tenuto',
    'accent_tremolo',
    'accent_trill',
    'accentStrong',
    'accentStrong_arpeggiate',
    'accentStrong_arpeggiate_fermata',
    'accentStrong_arpeggiate_staccato',
    'accentStrong_arpeggiate_tenuto',
    'accentStrong_breathMark',
    'accentStrong_breathMark_fermata',
    'accentStrong_fermata',
    'accentStrong_fermata_tremolo',
    'accentStrong_staccatissimo',
    'accentStrong_staccato',
    'accentStrong_staccato_tenuto',
    'accentStrong_staccato_tremolo',
    'accentStrong_staccato_trill',
    'accentStrong_tenuto',
    'accentStrong_tremolo',
    'accentStrong_trill',
    'arpeggiate',
    'arpeggiate_breathMark',
    'arpeggiate_fermata',
    'arpeggiate_fermata_staccato',
    'arpeggiate_fermata_tenuto',
    'arpeggiate_staccatissimo',
    'arpeggiate_staccatissimo_staccato',
    'arpeggiate_staccato',
    'arpeggiate_staccato_tenuto',
    'arpeggiate_tenuto',
    'arpeggiate_tremolo',
    'arpeggiate_trill',
    'breathMark',
    'breathMark_fermata',
    'breathMark_fermata_tenuto',
    'breathMark_staccato',
    'breathMark_tenuto',
    'breathMark_tremolo',
    'breathMark_trill',
    'fermata',
    'fermata_staccato',
    'fermata_tenuto',
    'fermata_tremolo',
    'fermata_trill',
    'fermata_turn',
    'mordent',
    'staccatissimo',
    'staccatissimo_staccato',
    'staccatissimo_staccato_tenuto',
    'staccatissimo_staccato_tenuto_trill',
    'staccatissimo_tenuto',
    'staccato',
    'staccato_tenuto',
    'staccato_tremolo',
    'staccato_trill',
    'staccato_turn',
    'tenuto',
    'tenuto_tremolo',
    'tenuto_trill',
    'tremolo',
    'trill',
    'trill_turn',
    'turn',
  ];

  const pdmxExtra = [
    'accent_accentStrong_tremolo',
    'accent_arpeggiate_staccatissimo',
    'accent_fermata_trill',
    'fermata_mordent_staccato_trill',
    'fermata_staccatissimo',
    'mordent_staccato',
    'mordent_trill',
  ];

  return [
    '.',
    '_',
    ...articulationsLieder,
    ...DYNAMICS_MODIFIER.map(d => `dynamic_${d}`),
    ...pdmxExtra,
  ];
}

export const LIFT_LIST = ['.', '_', '#', '##', 'N', 'b', 'bb'] as const;
export const POSITION_LIST = ['.', 'upper', 'upper2', 'lower', 'lower2'] as const;

export const RHYTHM_LIST = buildRhythmList();
export const PITCH_LIST = buildPitchList();
export const SLUR_LIST = buildSlurList();
export const ARTICULATION_LIST = buildArticulationList();

export function rhythmIdOf(token: string): number {
  return RHYTHM_LIST.indexOf(token);
}

export function pitchIdOf(token: string): number {
  return PITCH_LIST.indexOf(token);
}

export function liftIdOf(token: string): number {
  return (LIFT_LIST as readonly string[]).indexOf(token);
}

export function slurIdOf(token: string): number {
  return SLUR_LIST.indexOf(token);
}

export function articulationIdOf(token: string): number {
  return ARTICULATION_LIST.indexOf(token);
}
