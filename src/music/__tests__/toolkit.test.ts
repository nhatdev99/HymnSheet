import assert from 'node:assert/strict';
import test from 'node:test';
import { CIRCLE_OF_FIFTHS } from '../circleOfFifths';
import {
  analyzeFrequency,
  detectPitchAutocorrelation,
  STANDARD_GUITAR_STRINGS,
} from '../tunerMath';

test('analyzeFrequency identifies A4 (440 Hz) and E2 (82.41 Hz) accurately', () => {
  const a4 = analyzeFrequency(440);
  assert.ok(a4);
  assert.equal(a4.noteName, 'A4');
  assert.equal(a4.solfegeName, 'La');
  assert.equal(a4.cents, 0);
  assert.equal(a4.inTune, true);

  const e2 = analyzeFrequency(82.41);
  assert.ok(e2);
  assert.equal(e2.noteName, 'E2');
  assert.equal(e2.closestGuitarString.number, 6);
  assert.equal(e2.inTune, true);
});

test('detectPitchAutocorrelation recovers pure 110 Hz (A2 guitar string) sine wave', () => {
  const sampleRate = 44100;
  const buf = new Float32Array(2048);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = 0.5 * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
  }
  const detected = detectPitchAutocorrelation(buf, sampleRate);
  assert.ok(detected !== null);
  assert.ok(Math.abs(detected - 110) < 0.8, `expected ~110Hz, got ${detected}`);
});

test('STANDARD_GUITAR_STRINGS has 6 strings from E2 to E4', () => {
  assert.equal(STANDARD_GUITAR_STRINGS.length, 6);
  assert.equal(STANDARD_GUITAR_STRINGS[0].name, 'E2');
  assert.equal(STANDARD_GUITAR_STRINGS[5].name, 'E4');
});

test('CIRCLE_OF_FIFTHS has 12 keys with 7 diatonic major and minor chords each', () => {
  assert.equal(CIRCLE_OF_FIFTHS.length, 12);
  const cEntry = CIRCLE_OF_FIFTHS[0];
  assert.equal(cEntry.majorShort, 'C');
  assert.equal(cEntry.minorShort, 'Am');
  assert.equal(cEntry.majorChords.length, 7);
  assert.equal(cEntry.minorChords.length, 7);
  assert.deepEqual(
    cEntry.majorChords.map(c => c.symbol),
    ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
  );
  const gEntry = CIRCLE_OF_FIFTHS[1];
  assert.equal(gEntry.majorShort, 'G');
  assert.equal(gEntry.minorShort, 'Em');
  assert.equal(gEntry.majorChords[4].symbol, 'D');
});
