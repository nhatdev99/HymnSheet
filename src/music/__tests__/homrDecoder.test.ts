import assert from 'node:assert/strict';
import test from 'node:test';
import type { NativeOmrOutput } from '../../../modules/hymnsheet-omr';
import { decodeHomrToScore } from '../homrDecoder';
import { LIFT_LIST, PITCH_LIST, POSITION_LIST, RHYTHM_LIST } from '../homrVocab';
import { keyLabel, pitchLabel } from '../theory';

function idxOf(list: readonly string[], value: string): number {
  const i = list.indexOf(value);
  assert.notEqual(i, -1, `Expected vocabulary item "${value}"`);
  return i;
}

test('decodeHomrToScore decodes homr tokens + OCR chords & 2-verse Vietnamese lyrics into Score v2', () => {
  const padPos = idxOf(POSITION_LIST, 'upper');
  const dotLift = idxOf(LIFT_LIST, '.');
  const dotPitch = idxOf(PITCH_LIST, '.');

  const rawOutput: NativeOmrOutput = {
    imageWidth: 1200,
    imageHeight: 1600,
    staves: [
      {
        yTopNorm: 0.2,
        yBottomNorm: 0.3,
        xLeftNorm: 0.05,
        xRightNorm: 0.95,
        tokens: [
          {
            rhythmId: idxOf(RHYTHM_LIST, 'keySignature_1'),
            pitchId: dotPitch,
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.12,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'timeSignature/4'),
            pitchId: dotPitch,
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.16,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'note_4.'),
            pitchId: idxOf(PITCH_LIST, 'G4'),
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.25,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'note_8'),
            pitchId: idxOf(PITCH_LIST, 'A4'),
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.4,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'note_4'),
            pitchId: idxOf(PITCH_LIST, 'B4'),
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.55,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'note_4'),
            pitchId: idxOf(PITCH_LIST, 'F4'),
            liftId: dotLift, // should inherit F# from keySignature_1!
            positionId: padPos,
            slurId: 0,
            xNorm: 0.7,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'barline'),
            pitchId: dotPitch,
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.8,
          },
          {
            rhythmId: idxOf(RHYTHM_LIST, 'note_1'),
            pitchId: idxOf(PITCH_LIST, 'G4'),
            liftId: dotLift,
            positionId: padPos,
            slurId: 0,
            xNorm: 0.9,
          },
        ],
      },
    ],
    ocrBoxes: [
      // Title above first staff
      { text: 'Tình Chúa Cao Vời', xCenterNorm: 0.5, yCenterNorm: 0.06, widthNorm: 0.4, heightNorm: 0.03 },
      // Chords above staff
      { text: 'G', xCenterNorm: 0.25, yCenterNorm: 0.16, widthNorm: 0.04, heightNorm: 0.02 },
      { text: 'D7/F#', xCenterNorm: 0.7, yCenterNorm: 0.16, widthNorm: 0.08, heightNorm: 0.02 },
      // Verse 1 below staff
      { text: 'Chúa là ánh sáng', xCenterNorm: 0.475, yCenterNorm: 0.34, widthNorm: 0.55, heightNorm: 0.02 },
      // Verse 2 below Verse 1
      { text: 'Xin dâng lên Ngài', xCenterNorm: 0.475, yCenterNorm: 0.38, widthNorm: 0.55, heightNorm: 0.02 },
    ],
  };

  const result = decodeHomrToScore(rawOutput);
  assert.equal(result.score.title, 'Tình Chúa Cao Vời');
  assert.equal(keyLabel(result.score.key), 'G Major');
  assert.equal(result.score.meter, '4/4');
  assert.equal(result.score.verseCount, 2);
  assert.equal(result.score.measures.length, 2);

  const m0 = result.score.measures[0].entries;
  assert.equal(m0.length, 4);
  assert.equal(pitchLabel(m0[0].pitch!), 'G4');
  assert.equal(m0[0].duration, 4);
  assert.equal(m0[0].dotted, true);
  assert.equal(m0[0].chord, 'G');
  assert.equal(pitchLabel(m0[3].pitch!), 'F#4'); // inherited from G Major
  assert.equal(m0[3].chord, 'D7/F#');
  assert.equal(m0[0].lyrics?.[0], 'Chúa');
  assert.equal(m0[0].lyrics?.[1], 'Xin');

  const m1 = result.score.measures[1].entries;
  assert.equal(m1.length, 1);
  assert.equal(m1[0].duration, 16);
  assert.equal(pitchLabel(m1[0].pitch!), 'G4');
});

test('decodeHomrToScore returns friendly warning when no staves are recognized', () => {
  const empty: NativeOmrOutput = {
    imageWidth: 800,
    imageHeight: 600,
    staves: [],
    ocrBoxes: [],
  };
  const result = decodeHomrToScore(empty, 'Bản nháp');
  assert.equal(result.score.title, 'Bản nháp');
  assert.equal(result.score.measures.length, 1);
  assert.ok(result.warnings.length > 0);
});
