import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMusicXmlToScore } from '../musicxmlImport';
import { keyLabel, pitchLabel } from '../theory';

const SAMPLE_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Khúc Ca Tạ Ơn</work-title></work>
  <part-list><score-part id="P1"><part-name>Vocal</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><direction-type><rehearsal>ĐK</rehearsal></direction-type></direction>
      <harmony>
        <root><root-step>G</root-step></root>
        <kind>major</kind>
      </harmony>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>3</duration>
        <dot/>
        <lyric number="1"><text>Chúa</text></lyric>
        <lyric number="2"><text>Xin</text></lyric>
      </note>
      <note>
        <pitch><step>F</step><alter>1</alter><octave>4</octave></pitch>
        <duration>1</duration>
        <lyric number="1"><text>là</text></lyric>
        <lyric number="2"><text>dâng</text></lyric>
      </note>
      <harmony>
        <root><root-step>D</root-step></root>
        <kind>dominant</kind>
        <bass><bass-step>F</bass-step><bass-alter>1</bass-alter></bass>
      </harmony>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>4</duration>
        <tie type="start"/>
        <lyric number="1"><text>vua</text></lyric>
        <lyric number="2"><text>lên</text></lyric>
      </note>
    </measure>
  </part>
</score-partwise>`;

test('parseMusicXmlToScore extracts title, key, meter, dotted notes, ties, Vietnamese lyrics, and slash chords', () => {
  const result = parseMusicXmlToScore(SAMPLE_MUSICXML);
  const { score } = result;

  assert.equal(score.title, 'Khúc Ca Tạ Ơn');
  assert.equal(keyLabel(score.key), 'G Major');
  assert.equal(score.meter, '4/4');
  assert.equal(score.verseCount, 2);
  assert.equal(score.measures.length, 1);
  assert.equal(score.measures[0].section, 'ĐK');

  const entries = score.measures[0].entries;
  assert.equal(entries.length, 3);
  assert.equal(pitchLabel(entries[0].pitch!), 'G4');
  assert.equal(entries[0].duration, 4);
  assert.equal(entries[0].dotted, true);
  assert.equal(entries[0].chord, 'G');
  assert.deepEqual(entries[0].lyrics, ['Chúa', 'Xin']);

  assert.equal(pitchLabel(entries[1].pitch!), 'F#4');
  assert.equal(entries[1].duration, 2);

  assert.equal(entries[2].chord, 'D7/F#');
  assert.equal(entries[2].tieToNext, true);
});
