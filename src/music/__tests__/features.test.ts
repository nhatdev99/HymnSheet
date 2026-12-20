import assert from 'node:assert/strict';
import test from 'node:test';
import { exportScoreToChordSheetText } from '../chordSheetExport';
import { generateEarQuestion } from '../earTraining';
import { distributeLyricsToScore, tokenizeLyricsText } from '../lyricsDistribute';
import { buildPlaybackTimeline } from '../playback';
import { createSampleHymnScore, extractOpeningLyrics } from '../sampleScore';

test('sample hymn score has 8 measures, 2 verses, chords, and opening lyrics snippet', () => {
  const sample = createSampleHymnScore();
  assert.equal(sample.measures.length, 8);
  assert.equal(sample.verseCount, 2);
  assert.equal(sample.meter, '4/4');
  const snippet = extractOpeningLyrics(sample, 4);
  assert.ok(snippet.includes('Nắng sớm dịu êm'));
});

test('distributeLyricsToScore splits Vietnamese syllables and skips rests/ties', () => {
  const sample = createSampleHymnScore();
  const tokens = tokenizeLyricsText('A-lê-lui-a hát khen Chúa');
  assert.deepEqual(tokens, ['A-', 'lê-', 'lui-', 'a', 'hát', 'khen', 'Chúa']);

  const res = distributeLyricsToScore(sample, 0, 'Xin dâng lời ca tụng', 0, 0);
  assert.equal(res.placedCount, 5);
  assert.equal(res.score.measures[0].entries[0].lyrics?.[0], 'Xin');
  assert.equal(res.score.measures[0].entries[3].lyrics?.[0], 'ca');
  assert.equal(res.score.measures[1].entries[0].lyrics?.[0], 'tụng');
});

test('exportScoreToChordSheetText outputs readable lyrics and inline chords', () => {
  const sample = createSampleHymnScore();
  const txt = exportScoreToChordSheetText(sample);
  assert.ok(txt.includes('KHÚC CA BÌNH AN'));
  assert.ok(txt.includes('[C]Nắng'));
  assert.ok(txt.includes('[Điệp khúc]'));
  assert.ok(txt.includes('Lời 2'));
});

test('all 4 arpeggio patterns generate valid accompaniment events', () => {
  const sample = createSampleHymnScore();
  for (const pattern of ['up-down', 'ballad', 'alberti', 'guitar-strum'] as const) {
    const tl = buildPlaybackTimeline(sample, {
      instrument: 'piano',
      accompanimentStyle: 'arpeggio',
      arpeggioPattern: pattern,
    });
    const chordEvents = tl.events.filter(e => e.kind === 'chord');
    assert.ok(chordEvents.length >= 16, `expected rich events for ${pattern}`);
  }
});

test('ear training generates valid 4-option questions for note, chord, and interval modes', () => {
  const deterministicRng = () => 0.37;
  for (const mode of ['note', 'chord', 'interval'] as const) {
    const q = generateEarQuestion(mode, 'basic', deterministicRng);
    assert.equal(q.options.length, 4);
    assert.ok(q.options.some(o => o.id === q.answerId));
    assert.ok(q.midis.length >= 1);
  }
});
