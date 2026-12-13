import assert from 'node:assert/strict';
import test from 'node:test';
import { readScores } from '../../score';

test('readScores transparently migrates legacy v1 scores to v2 without losing notes', () => {
  const legacyV1 = JSON.stringify([
    {
      id: 'legacy-1',
      title: 'Thánh ca cũ',
      meter: 3,
      measures: [
        [
          { pitch: 0, duration: 4 },
          { pitch: 2, duration: 4 },
          { pitch: null, duration: 4 },
        ],
        [{ pitch: 4, duration: 8 }, { pitch: 5, duration: 4 }],
      ],
    },
  ]);

  const scores = readScores(legacyV1);
  assert.equal(scores.length, 1);
  assert.equal(scores[0].version, 2);
  assert.equal(scores[0].title, 'Thánh ca cũ');
  assert.equal(scores[0].meter, '3/4');
  assert.deepEqual(scores[0].key, { fifths: 0, mode: 'major' });
  assert.equal(scores[0].verseCount, 1);
  assert.equal(scores[0].measures.length, 2);
  assert.deepEqual(scores[0].measures[0].entries[0].pitch, { step: 0, alter: 0 });
  assert.equal(scores[0].measures[0].entries[2].pitch, null);
});
