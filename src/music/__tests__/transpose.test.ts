import assert from 'node:assert/strict';
import test from 'node:test';
import { createScore } from '../../score';
import { keyLabel, pitchLabel, pitchToMidi } from '../theory';
import {
  changeKeyOnly,
  shiftScoreOctave,
  transposeChordSymbol,
  transposeScore,
  transposeScoreToKey,
} from '../transpose';

test('transposeChordSymbol handles roots, qualities, and slash bass notes', () => {
  assert.equal(transposeChordSymbol('G/B', 2, false), 'A/C#');
  assert.equal(transposeChordSymbol('Dm7', -2, true), 'Cm7');
  assert.equal(transposeChordSymbol('Fmaj7', 1, true), 'Gbmaj7');
  assert.equal(transposeChordSymbol('Am/E', 3, true), 'Cm/G');
  assert.equal(transposeChordSymbol('C', 7, false), 'G');
});

test('transposeScore shifts key, spelled pitches, and chords while preserving lyrics', () => {
  const score = createScore({
    title: 'Test Hymn',
    key: { fifths: 0, mode: 'major' },
    measures: [
      {
        section: 'ĐK',
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4, chord: 'C', lyrics: ['Chúa'] }, // C4
          { pitch: { step: 2, alter: 0 }, duration: 4, lyrics: ['yêu'] }, // E4
          { pitch: { step: 4, alter: 0 }, duration: 4, chord: 'G/B', lyrics: ['thương'] }, // G4
          { pitch: { step: 6, alter: 0 }, duration: 4, lyrics: ['con'] }, // B4
        ],
      },
    ],
  });

  // Transpose +2 semitones: C Major -> D Major
  const up2 = transposeScore(score, 2);
  assert.equal(keyLabel(up2.score.key), 'D Major');
  assert.equal(up2.notesChanged, 4);
  assert.equal(up2.chordsChanged, 2);

  const entries = up2.score.measures[0].entries;
  assert.equal(pitchLabel(entries[0].pitch!), 'D4');
  assert.equal(pitchLabel(entries[1].pitch!), 'F#4');
  assert.equal(pitchLabel(entries[2].pitch!), 'A4');
  assert.equal(pitchLabel(entries[3].pitch!), 'C#5');
  assert.equal(entries[0].chord, 'D');
  assert.equal(entries[2].chord, 'A/C#');
  assert.deepEqual(entries[0].lyrics, ['Chúa']);
  assert.equal(up2.score.measures[0].section, 'ĐK');

  // Round-trip -2 semitones returns exact original pitches & chords
  const back = transposeScore(up2.score, -2);
  assert.equal(keyLabel(back.score.key), 'C Major');
  assert.equal(pitchLabel(back.score.measures[0].entries[1].pitch!), 'E4');
  assert.equal(back.score.measures[0].entries[2].chord, 'G/B');
});

test('transposeScore detects out-of-range notes and shiftScoreOctave restores range', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    measures: [
      {
        entries: [
          { pitch: { step: 13, alter: 0 }, duration: 8 }, // B5
          { pitch: { step: 14, alter: 0 }, duration: 8 }, // C6
        ],
      },
    ],
  });

  const up = transposeScore(score, 4); // E Major -> D#6, E6 (above C6!)
  assert.equal(up.outOfRangeHigh, 2);
  assert.equal(pitchToMidi(up.score.measures[0].entries[1].pitch!), 88); // E6

  const shiftedDown = shiftScoreOctave(up.score, -1);
  assert.equal(shiftedDown.outOfRangeHigh, 0);
  assert.equal(pitchToMidi(shiftedDown.score.measures[0].entries[1].pitch!), 76); // E5
});

test('transposeScoreToKey and changeKeyOnly work cleanly', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    measures: [
      {
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16, chord: 'C' }],
      },
    ],
  });

  const keyChanged = changeKeyOnly(score, { fifths: 1, mode: 'major' });
  assert.equal(keyLabel(keyChanged.key), 'G Major');
  assert.equal(pitchLabel(keyChanged.measures[0].entries[0].pitch!), 'C4');
  assert.equal(keyChanged.measures[0].entries[0].chord, 'C');

  const transposed = transposeScoreToKey(score, { fifths: -1, mode: 'major' });
  assert.equal(keyLabel(transposed.score.key), 'F Major');
  assert.equal(transposed.score.measures[0].entries[0].chord, 'F');
});
