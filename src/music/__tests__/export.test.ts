import assert from 'node:assert/strict';
import test from 'node:test';
import { exportScoreToJson } from '../jsonExport';
import { parseJsonToScore, SAMPLE_SCORE_JSON } from '../jsonImport';
import { exportScoreToMusicXml } from '../musicxmlExport';
import { parseMusicXmlToScore } from '../musicxmlImport';
import { buildPrintableSheetHtml } from '../pdfHtmlExport';
import { keyLabel, pitchLabel } from '../theory';

test('exportScoreToJson round-trips cleanly with composer, tempo, chords, and Vietnamese lyrics', () => {
  const initial = parseJsonToScore(SAMPLE_SCORE_JSON).score;
  const exported = exportScoreToJson(initial);
  const reimported = parseJsonToScore(exported);

  assert.equal(reimported.warnings.length, 0);
  assert.equal(reimported.score.title, initial.title);
  assert.equal(reimported.score.composer, 'Khuyết danh');
  assert.equal(reimported.score.tempo, '♩ = 84 · Khoan thai');
  assert.equal(reimported.score.meter, initial.meter);
  assert.equal(keyLabel(reimported.score.key), keyLabel(initial.key));
  assert.equal(reimported.score.verseCount, 2);
  assert.equal(reimported.score.measures.length, initial.measures.length);
  assert.equal(reimported.score.measures[0].section, 'ĐK');
  assert.equal(reimported.score.measures[2].entries[1].chord, 'D7/F#');
  assert.deepEqual(reimported.score.measures[0].entries[0].lyrics, ['Chúa', 'Xin']);
});

test('exportScoreToMusicXml round-trips melody, key, meter, chords, ties, and multi-verse lyrics', () => {
  const initial = parseJsonToScore(SAMPLE_SCORE_JSON).score;
  initial.measures[0].entries[3].tieToNext = true;

  const xml = exportScoreToMusicXml(initial);
  assert.ok(xml.includes('<score-partwise version="4.0">'));
  assert.ok(xml.includes('<work-title>Khúc Ca Tạ Ơn</work-title>'));
  assert.ok(xml.includes('<creator type="composer">Khuyết danh</creator>'));
  assert.ok(xml.includes('<rehearsal>ĐK</rehearsal>'));
  assert.ok(xml.includes('<bass-step>F</bass-step>'));
  assert.ok(xml.includes('<tie type="start"/>'));

  const reimported = parseMusicXmlToScore(xml);
  assert.equal(reimported.warnings.length, 0);
  assert.equal(reimported.score.title, 'Khúc Ca Tạ Ơn');
  assert.equal(reimported.score.composer, 'Khuyết danh');
  assert.equal(keyLabel(reimported.score.key), 'G Major');
  assert.equal(reimported.score.meter, '4/4');
  assert.equal(reimported.score.verseCount, 2);
  assert.equal(reimported.score.measures.length, 4);
  assert.equal(reimported.score.measures[0].entries[0].chord, 'G');
  assert.equal(reimported.score.measures[2].entries[1].chord, 'D7/F#');
  assert.equal(pitchLabel(reimported.score.measures[2].entries[2].pitch!), 'F#4');
  assert.equal(reimported.score.measures[0].entries[3].tieToNext, true);
  assert.deepEqual(reimported.score.measures[0].entries[0].lyrics, ['Chúa', 'Xin']);
});

test('buildPrintableSheetHtml generates A4 vector SVG with options and HTML escaping', () => {
  const score = parseJsonToScore(SAMPLE_SCORE_JSON).score;
  score.title = 'Thánh Ca <Đêm> & "Ánh Sáng"';

  const htmlDefault = buildPrintableSheetHtml(score, {
    measuresPerRow: 4,
    showChords: true,
    showLyrics: true,
  });

  assert.ok(htmlDefault.includes('@page'));
  assert.ok(htmlDefault.includes('size: A4 portrait'));
  assert.ok(htmlDefault.includes('<svg'));
  assert.ok(htmlDefault.includes('Thánh Ca &lt;Đêm&gt; &amp; &quot;Ánh Sáng&quot;'));
  assert.ok(htmlDefault.includes('Khuyết danh'));
  assert.ok(htmlDefault.includes('D7/F#'));
  assert.ok(htmlDefault.includes('Chúa'));

  const htmlNoChordsNoLyrics = buildPrintableSheetHtml(score, {
    measuresPerRow: 3,
    showChords: false,
    showLyrics: false,
  });
  assert.ok(!htmlNoChordsNoLyrics.includes('D7/F#'));
  assert.ok(!htmlNoChordsNoLyrics.includes('>Chúa<'));
});
