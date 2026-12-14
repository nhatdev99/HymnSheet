import assert from 'node:assert/strict';
import test from 'node:test';
import { parseJsonToScore, SAMPLE_SCORE_JSON } from '../jsonImport';
import { keyLabel, pitchLabel } from '../theory';

test('SAMPLE_SCORE_JSON parses cleanly with zero warnings', () => {
  const result = parseJsonToScore(SAMPLE_SCORE_JSON);
  assert.equal(result.warnings.length, 0);
  assert.equal(result.score.version, 2);
  assert.equal(result.score.title, 'Khúc Ca Tạ Ơn');
  assert.equal(keyLabel(result.score.key), 'G Major');
  assert.equal(result.score.meter, '4/4');
  assert.equal(result.score.verseCount, 2);
  assert.equal(result.score.measures.length, 4);
  assert.equal(result.score.measures[0].section, 'ĐK');
  assert.equal(result.score.measures[0].entries[0].chord, 'G');
  assert.equal(result.score.measures[0].entries[0].dotted, true);
  assert.equal(result.score.measures[2].entries[1].chord, 'D7/F#');
  assert.equal(pitchLabel(result.score.measures[2].entries[2].pitch!), 'F#4');
});

test('parseJsonToScore handles wrapped { score }, native v2, legacy v1, and overflow balancing', () => {
  // Wrapped object with overflow measure
  const wrapped = JSON.stringify({
    score: {
      title: 'Test Overflow',
      meter: '3/4',
      key: { fifths: -1, mode: 'major' },
      measures: [
        {
          entries: [
            { pitch: 'F4', duration: 'half', chord: 'F', lyric: 'Xin' },
            { pitch: 'A4', duration: 'half', lyric: 'chúa' }, // 8+8=16 > 12 ticks in 3/4
          ],
        },
      ],
    },
  });

  const out = parseJsonToScore(wrapped);
  assert.equal(keyLabel(out.score.key), 'F Major');
  assert.equal(out.score.measures[0].entries[1].duration, 4); // trimmed to fit 3/4
  assert.deepEqual(out.score.measures[0].entries[0].lyrics, ['Xin']);
  assert.ok(out.warnings.some(w => w.includes('dư phách')));

  // Legacy v1 JSON
  const legacyV1 = JSON.stringify({
    id: 'old-id',
    title: 'V1 Score',
    meter: 3,
    measures: [[{ pitch: 0, duration: 4 }, { pitch: null, duration: 8 }]],
  });
  const v1Out = parseJsonToScore(legacyV1);
  assert.equal(v1Out.score.meter, '3/4');
  assert.notEqual(v1Out.score.id, 'old-id'); // fresh ID generated on import
});

test('parseJsonToScore rejects invalid JSON with clear error', () => {
  assert.throws(() => parseJsonToScore('{ bad json'), /định dạng/);
  assert.throws(() => parseJsonToScore('{}'), /ô nhịp/);
});
