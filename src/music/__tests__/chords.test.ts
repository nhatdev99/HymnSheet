import assert from 'node:assert/strict';
import test from 'node:test';
import { createScore } from '../../score';
import { applySuggestedChords, suggestChordsForMeasure, suggestChordsForScore } from '../chords';

test('suggestChordsForScore generates musically sound cadence and top 3 alternatives', () => {
  // Simple 4-bar hymn melody in C Major: C-E-G-E | F-A-C-A | D-G-B-G | C (whole)
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4 }, // C4
          { pitch: { step: 2, alter: 0 }, duration: 4 }, // E4
          { pitch: { step: 4, alter: 0 }, duration: 4 }, // G4
          { pitch: { step: 2, alter: 0 }, duration: 4 }, // E4
        ],
      },
      {
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 4 }, // F4
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // A4
          { pitch: { step: 7, alter: 0 }, duration: 4 }, // C5
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // A4
        ],
      },
      {
        entries: [
          { pitch: { step: 1, alter: 0 }, duration: 4 }, // D4
          { pitch: { step: 4, alter: 0 }, duration: 4 }, // G4
          { pitch: { step: 6, alter: 0 }, duration: 4 }, // B4
          { pitch: { step: 4, alter: 0 }, duration: 4 }, // G4
        ],
      },
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 16 }, // C4
        ],
      },
    ],
  });

  const basic = suggestChordsForScore(score, 'basic', '1-per-bar');
  assert.equal(basic.length, 4);
  assert.equal(basic[0].best.symbol, 'C');
  assert.equal(basic[1].best.symbol, 'F');
  assert.ok(basic[2].best.symbol === 'G' || basic[2].best.symbol === 'G7');
  assert.equal(basic[3].best.symbol, 'C');
  assert.equal(basic[0].alternatives.length, 3);

  // Rich mode includes extended/slash chords among candidates
  const richMeasure = suggestChordsForMeasure(score, 2, 'rich', '1-per-bar');
  assert.equal(richMeasure.length, 3);
});

test('applySuggestedChords preserves existing chords by default and overwrites when requested', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    measures: [
      {
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16, chord: 'Am' }],
      },
      {
        entries: [{ pitch: { step: 4, alter: 0 }, duration: 16 }],
      },
    ],
  });

  const preserved = applySuggestedChords(score, {
    style: 'basic',
    density: '1-per-bar',
    overwriteExisting: false,
  });
  assert.equal(preserved.score.measures[0].entries[0].chord, 'Am');
  assert.ok(preserved.score.measures[1].entries[0].chord);
  assert.equal(preserved.skippedCount, 1);
  assert.equal(preserved.appliedCount, 1);

  const overwritten = applySuggestedChords(score, {
    style: 'basic',
    density: '1-per-bar',
    overwriteExisting: true,
  });
  assert.equal(overwritten.score.measures[0].entries[0].chord, 'C');
});
