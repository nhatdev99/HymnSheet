import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDisplayedAccidentals,
  entryTicks,
  findNextLyricPosition,
  fitsMeasure,
  isTiedContinuation,
  keyAlterationForLetter,
  keyLabel,
  meterTicks,
  parsePitchString,
  pitchLabel,
  pitchToMidi,
} from '../theory';
import type { Entry, Measure } from '../types';

test('pitchToMidi and pitchLabel handle negative steps and accidentals accurately', () => {
  assert.equal(pitchToMidi({ step: 0, alter: 0 }), 60); // C4
  assert.equal(pitchToMidi({ step: -3, alter: 0 }), 55); // G3
  assert.equal(pitchToMidi({ step: -1, alter: 0 }), 59); // B3
  assert.equal(pitchToMidi({ step: 3, alter: 1 }), 66); // F#4
  assert.equal(pitchToMidi({ step: 6, alter: -1 }), 70); // Bb4
  assert.equal(pitchToMidi({ step: 14, alter: 0 }), 84); // C6

  assert.equal(pitchLabel({ step: -3, alter: 0 }), 'G3');
  assert.equal(pitchLabel({ step: 3, alter: 1 }), 'F#4');
  assert.equal(pitchLabel({ step: 6, alter: -1 }), 'Bb4');
  assert.equal(pitchLabel({ step: 14, alter: 0 }), 'C6');

  assert.deepEqual(parsePitchString('F#4'), { step: 3, alter: 1 });
  assert.deepEqual(parsePitchString('Bb3'), { step: -1, alter: -1 });
});

test('keyLabel and keyAlterationForLetter follow circle of fifths', () => {
  assert.equal(keyLabel({ fifths: 0, mode: 'major' }), 'C Major');
  assert.equal(keyLabel({ fifths: 0, mode: 'minor' }), 'A Minor');
  assert.equal(keyLabel({ fifths: 1, mode: 'major' }), 'G Major');
  assert.equal(keyLabel({ fifths: -1, mode: 'major' }), 'F Major');
  assert.equal(keyLabel({ fifths: -2, mode: 'major' }), 'Bb Major');
  assert.equal(keyLabel({ fifths: 3, mode: 'minor' }), 'F# Minor');

  // G Major (+1): F is sharp (letter 3)
  assert.equal(keyAlterationForLetter(1, 3), 1);
  assert.equal(keyAlterationForLetter(1, 0), 0);
  // Bb Major (-2): B (6) and E (2) are flat
  assert.equal(keyAlterationForLetter(-2, 6), -1);
  assert.equal(keyAlterationForLetter(-2, 2), -1);
  assert.equal(keyAlterationForLetter(-2, 5), 0);
});

test('meterTicks, dotted notes, and sixteenth notes validate measure capacity', () => {
  assert.equal(meterTicks('2/4'), 8);
  assert.equal(meterTicks('3/4'), 12);
  assert.equal(meterTicks('4/4'), 16);
  assert.equal(meterTicks('6/8'), 12);

  assert.equal(entryTicks({ duration: 8, dotted: true }), 12);
  assert.equal(entryTicks({ duration: 4, dotted: true }), 6);
  assert.equal(entryTicks({ duration: 2, dotted: true }), 3);
  assert.equal(entryTicks({ duration: 1 }), 1);

  const bar68: Entry[] = [
    { pitch: { step: 0, alter: 0 }, duration: 4, dotted: true }, // 6 ticks
    { pitch: { step: 2, alter: 0 }, duration: 2, dotted: true }, // 3 ticks
    { pitch: { step: 3, alter: 0 }, duration: 1 }, // 1 tick
    { pitch: { step: 4, alter: 0 }, duration: 2 }, // 2 ticks
  ];
  assert.equal(fitsMeasure(bar68, '6/8'), true);
  assert.equal(fitsMeasure(bar68, '2/4'), false);
});

test('computeDisplayedAccidentals respects key signature, in-bar persistence, and barline ties', () => {
  // In G Major (+1, F#): F#4 shows nothing, F♮4 shows 0 (natural), next F♮4 shows nothing, F#4 shows +1
  const entries: Entry[] = [
    { pitch: { step: 3, alter: 1 }, duration: 4 },
    { pitch: { step: 3, alter: 0 }, duration: 4 },
    { pitch: { step: 3, alter: 0 }, duration: 4 },
    { pitch: { step: 3, alter: 1 }, duration: 4 },
  ];
  assert.deepEqual(computeDisplayedAccidentals(entries, 1), [null, 0, null, 1]);

  // Tied accidental across barline does not repeat on beat 1
  const tiedBar: Entry[] = [
    { pitch: { step: 3, alter: 1 }, duration: 4 },
    { pitch: { step: 3, alter: 1 }, duration: 4 },
  ];
  assert.deepEqual(computeDisplayedAccidentals(tiedBar, 0, { step: 3, alter: 1 }), [null, 1]);
});

test('lyric navigation skips rests and tied continuation notes across measures', () => {
  const measures: Measure[] = [
    {
      entries: [
        { pitch: { step: 0, alter: 0 }, duration: 4 },
        { pitch: null, duration: 4 },
        { pitch: { step: 4, alter: 0 }, duration: 8, tieToNext: true },
      ],
    },
    {
      entries: [
        { pitch: { step: 4, alter: 0 }, duration: 4 }, // tied continuation
        { pitch: { step: 5, alter: 0 }, duration: 4 },
      ],
    },
  ];
  assert.equal(isTiedContinuation(measures, 1, 0), true);
  assert.equal(isTiedContinuation(measures, 1, 1), false);
  assert.deepEqual(findNextLyricPosition(measures, 0, 0), { measureIndex: 0, entryIndex: 2 });
  assert.deepEqual(findNextLyricPosition(measures, 0, 2), { measureIndex: 1, entryIndex: 1 });
});
