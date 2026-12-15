import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyPerformanceTransform,
  computeAutoScrollPxPerSec,
  createScore,
  parseTempoBpm,
  suggestGuitarCapos,
} from '../../score';

describe('performance live transform & Guitar Capo', () => {
  it('transposes temporarily without mutating the original score', () => {
    const original = createScore({
      title: 'Thánh ca thử nghiệm',
      key: { fifths: 0, mode: 'major' }, // C Major
      measures: [
        {
          entries: [
            { pitch: { step: 0, alter: 0 }, duration: 4, chord: 'C', lyrics: ['Lạy'] },
            { pitch: { step: 2, alter: 0 }, duration: 4, chord: 'G/B', lyrics: ['Chúa'] },
            { pitch: { step: 4, alter: 0 }, duration: 8, chord: 'Am7', lyrics: ['trời'] },
          ],
        },
      ],
    });

    const result = applyPerformanceTransform(original, 2, 0); // +2 semitones -> D Major
    assert.equal(result.soundingKey.fifths, 2);
    assert.equal(result.capoShapeKey, null);
    assert.equal(result.displayScore.measures[0].entries[0].chord, 'D');
    assert.equal(result.displayScore.measures[0].entries[1].chord, 'A/C#');
    assert.equal(result.displayScore.measures[0].entries[2].chord, 'Bm7');

    // Original score remains completely untouched
    assert.equal(original.key.fifths, 0);
    assert.equal(original.measures[0].entries[0].chord, 'C');
    assert.equal(original.measures[0].entries[0].pitch?.step, 0);
  });

  it('applies Guitar Capo to chord symbols only while keeping melody pitches at sounding pitch', () => {
    const bbScore = createScore({
      title: 'Bài giọng Bb',
      key: { fifths: -2, mode: 'major' }, // Bb Major
      measures: [
        {
          entries: [
            { pitch: { step: 6, alter: -1 }, duration: 4, chord: 'Bb' },
            { pitch: { step: 2, alter: -1 }, duration: 4, chord: 'Eb' },
            { pitch: { step: 3, alter: 0 }, duration: 4, chord: 'F7' },
            { pitch: { step: 6, alter: -1 }, duration: 4, chord: 'Bb/D' },
          ],
        },
      ],
    });

    const result = applyPerformanceTransform(bbScore, 0, 3); // Capo 3 -> G Major shapes
    assert.equal(result.soundingKey.fifths, -2);
    assert.equal(result.capoShapeKey?.fifths, 1); // G Major
    assert.equal(result.displayScore.key.fifths, -2); // Staff key remains Bb Major

    // Melody pitches remain at Bb sounding pitch
    assert.deepEqual(result.displayScore.measures[0].entries[0].pitch, { step: 6, alter: -1 });
    assert.deepEqual(result.displayScore.measures[0].entries[1].pitch, { step: 2, alter: -1 });

    // Chords shift down by 3 semitones into open G shapes (including slash bass)
    assert.equal(result.displayScore.measures[0].entries[0].chord, 'G');
    assert.equal(result.displayScore.measures[0].entries[1].chord, 'C');
    assert.equal(result.displayScore.measures[0].entries[2].chord, 'D7');
    assert.equal(result.displayScore.measures[0].entries[3].chord, 'G/B');
  });

  it('combines live transposition and Capo cleanly', () => {
    const gScore = createScore({
      key: { fifths: 1, mode: 'major' }, // G Major
      measures: [{ entries: [{ pitch: { step: 4, alter: 0 }, duration: 16, chord: 'G' }] }],
    });

    // +3 semitones -> Bb Major sounding, Capo 3 -> back to G guitar shape!
    const result = applyPerformanceTransform(gScore, 3, 3);
    assert.equal(result.soundingKey.fifths, -2); // Bb Major
    assert.equal(result.capoShapeKey?.fifths, 1); // G Major shape
    assert.equal(result.displayScore.measures[0].entries[0].chord, 'G');
    assert.equal(result.soundingScore.measures[0].entries[0].chord, 'Bb');
  });

  it('suggests comfortable open-chord Capo frets for flat/sharp keys', () => {
    const bbSuggestions = suggestGuitarCapos({ fifths: -2, mode: 'major' });
    assert.ok(bbSuggestions.length >= 2);
    assert.equal(bbSuggestions[0].fret, 3);
    assert.equal(bbSuggestions[0].shapeLabel, 'G');

    const fSharpMinorSuggestions = suggestGuitarCapos({ fifths: 3, mode: 'minor' });
    assert.ok(fSharpMinorSuggestions.some(s => s.fret === 2 && s.shapeLabel === 'Em'));
  });

  it('parses tempo BPM strings and computes bounded auto-scroll speeds', () => {
    assert.equal(parseTempoBpm('♩ = 84 · Khoan thai'), 84);
    assert.equal(parseTempoBpm('120 bpm'), 120);
    assert.equal(parseTempoBpm('Nhẹ nhàng'), null);
    assert.equal(parseTempoBpm(undefined), null);

    const normal = computeAutoScrollPxPerSec({
      scrollableDistancePx: 1200,
      measureCount: 16,
      meter: '4/4',
      bpm: 80,
      speedMultiplier: 1.0,
    });
    const fast = computeAutoScrollPxPerSec({
      scrollableDistancePx: 1200,
      measureCount: 16,
      meter: '4/4',
      bpm: 80,
      speedMultiplier: 2.0,
    });
    assert.ok(normal > 6 && normal < 180);
    assert.ok(fast > normal);
  });
});
