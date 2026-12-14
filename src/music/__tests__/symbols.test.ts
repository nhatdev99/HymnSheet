import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBeamGroups,
  computeHairpinSpans,
  computeSlurSpans,
  computeTupletBrackets,
  createScore,
  effectiveKeyAtMeasure,
  entryTicks,
  findNextLyricPosition,
  fitsMeasure,
  getMelismaEndIndexInMeasure,
  isLyricContinuation,
  measureLength,
  normalizeChordSymbol,
  shortKeyLabel,
  transposeScore,
} from '../../score';
import { decodeHomrToScore } from '../homrDecoder';
import {
  articulationIdOf,
  liftIdOf,
  pitchIdOf,
  rhythmIdOf,
  slurIdOf,
} from '../homrVocab';
import { exportScoreToJson } from '../jsonExport';
import { parseJsonToScore } from '../jsonImport';
import { exportScoreToMusicXml } from '../musicxmlExport';
import { parseMusicXmlToScore } from '../musicxmlImport';
import { BRAND_LOGO_PATH, buildPrintableSheetHtml } from '../pdfHtmlExport';
import type { Entry, Score } from '../types';

test('triplet tick math fits standard 4/4 measures accurately', () => {
  const threeEighths: Entry[] = [
    { pitch: { step: 0, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 1, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 2, alter: 0 }, duration: 2, tuplet: 3 },
  ];
  assert.equal(measureLength(threeEighths), 4);
  assert.equal(fitsMeasure(threeEighths, '4/4'), true);

  // Rest + 2 eighths triplet (like "Lý Do Ngài Đến" page 3) + 3 quarters = 16 ticks exact
  const mixedBar: Entry[] = [
    { pitch: null, duration: 2, tuplet: 3 },
    { pitch: { step: 4, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 5, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 4, alter: 0 }, duration: 4 },
    { pitch: { step: 2, alter: 0 }, duration: 4 },
    { pitch: { step: 0, alter: 0 }, duration: 4 },
  ];
  assert.equal(measureLength(mixedBar), 16);
  assert.equal(fitsMeasure(mixedBar, '4/4'), true);
  assert.ok(Math.abs(entryTicks({ duration: 4, tuplet: 3 }) - 8 / 3) < 1e-6);
});

test('auto-beaming handles 1/8 pairs, 1/8.+1/16 stub, and triplet brackets', () => {
  const entries: Entry[] = [
    { pitch: { step: 2, alter: 0 }, duration: 2, dotted: true },
    { pitch: { step: 3, alter: 0 }, duration: 1 },
    { pitch: { step: 4, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 5, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 4, alter: 0 }, duration: 2, tuplet: 3 },
  ];
  const groups = computeBeamGroups(entries, '4/4');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].indices, [0, 1]);
  assert.deepEqual(groups[0].secondarySegments, [{ from: 1, to: 1, stub: 'left' }]);
  assert.deepEqual(groups[1].indices, [2, 3, 4]);
  assert.equal(groups[1].tuplet, 3);

  const tuplets = computeTupletBrackets(entries, groups);
  assert.equal(tuplets.length, 1);
  assert.equal(tuplets[0].isBeamed, true);
  assert.deepEqual(tuplets[0].indices, [2, 3, 4]);

  // Mixed rest + 2 eighths triplet produces an unbeamed bracket
  const restTriplet: Entry[] = [
    { pitch: null, duration: 2, tuplet: 3 },
    { pitch: { step: 4, alter: 0 }, duration: 2, tuplet: 3 },
    { pitch: { step: 5, alter: 0 }, duration: 2, tuplet: 3 },
  ];
  const rtBeams = computeBeamGroups(restTriplet, '4/4');
  const rtBrackets = computeTupletBrackets(restTriplet, rtBeams);
  assert.equal(rtBrackets.length, 1);
  assert.equal(rtBrackets[0].isBeamed, false);
  assert.deepEqual(rtBrackets[0].indices, [0, 1, 2]);
});

test('slur melisma continuation skips interior slur notes during lyric navigation', () => {
  const score = createScore({
    measures: [
      {
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 4, slur: 'start', lyrics: ['Chúa'] },
          { pitch: { step: 5, alter: 0 }, duration: 4 },
          { pitch: { step: 6, alter: 0 }, duration: 4, slur: 'end' },
          { pitch: { step: 7, alter: 0 }, duration: 4, lyrics: ['yêu'] },
        ],
      },
    ],
  });

  assert.deepEqual(computeSlurSpans(score.measures), [
    { startMeasure: 0, startEntry: 0, endMeasure: 0, endEntry: 2 },
  ]);
  assert.equal(isLyricContinuation(score.measures, 0, 0), false);
  assert.equal(isLyricContinuation(score.measures, 0, 1), true);
  assert.equal(isLyricContinuation(score.measures, 0, 2), true);
  assert.equal(isLyricContinuation(score.measures, 0, 3), false);
  assert.deepEqual(findNextLyricPosition(score.measures, 0, 0), { measureIndex: 0, entryIndex: 3 });
  assert.deepEqual(getMelismaEndIndexInMeasure(score.measures, 0, 0), {
    endEntryInMeasure: 2,
    continuesPastBar: false,
  });
});

test('mid-song key changes (C -> Ab -> D) transpose cleanly (+2 semitones -> D -> Bb -> E)', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    measures: [
      { entries: [{ pitch: { step: 0, alter: 0 }, duration: 16, chord: 'C9' }] },
      {
        keyChange: { fifths: -4, mode: 'major' },
        entries: [{ pitch: { step: 5, alter: -1 }, duration: 16, chord: 'Ebsus4' }],
      },
      {
        keyChange: { fifths: 2, mode: 'major' },
        entries: [{ pitch: { step: 1, alter: 0 }, duration: 16, chord: 'D9' }],
      },
    ],
  });

  assert.equal(shortKeyLabel(effectiveKeyAtMeasure(score, 0)), 'C');
  assert.equal(shortKeyLabel(effectiveKeyAtMeasure(score, 1)), 'Ab');
  assert.equal(shortKeyLabel(effectiveKeyAtMeasure(score, 2)), 'D');

  const transposed = transposeScore(score, 2).score;
  assert.equal(shortKeyLabel(transposed.key), 'D');
  assert.equal(shortKeyLabel(transposed.measures[1].keyChange!), 'Bb');
  assert.equal(shortKeyLabel(transposed.measures[2].keyChange!), 'E');
  assert.equal(transposed.measures[0].entries[0].chord, 'D9');
  assert.equal(transposed.measures[1].entries[0].chord, 'Fsus4');
  assert.equal(transposed.measures[2].entries[0].chord, 'E9');
});

test('normalizeChordSymbol cleans Unicode superscripts, accidentals, dim & slash chords', () => {
  assert.equal(normalizeChordSymbol('A m⁹ / G'), 'Am9/G');
  assert.equal(normalizeChordSymbol('E♭ sus⁴'), 'Ebsus4');
  assert.equal(normalizeChordSymbol('F♯°⁷'), 'F#dim7');
  assert.equal(normalizeChordSymbol('E♭m / G♭'), 'Ebm/Gb');
});

test('decodeHomrToScore automatically decodes ties, slurs, triplets, mid-song keyChange, repeats, voltas, articulations & dynamics', () => {
  const result = decodeHomrToScore({
    imageWidth: 1200,
    imageHeight: 1600,
    staves: [
      {
        yTopNorm: 0.2,
        yBottomNorm: 0.35,
        xLeftNorm: 0.05,
        xRightNorm: 0.95,
        tokens: [
          { rhythmId: rhythmIdOf('clef_G2'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.06 },
          { rhythmId: rhythmIdOf('keySignature_0'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.08 },
          { rhythmId: rhythmIdOf('timeSignature/4'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.1 },
          { rhythmId: rhythmIdOf('repeatStart'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.12 },
          { rhythmId: rhythmIdOf('dynamic_mf'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.14 },
          { rhythmId: rhythmIdOf('note_12'), pitchId: pitchIdOf('C5'), liftId: liftIdOf('_'), positionId: 1, articulationId: articulationIdOf('accent'), slurId: slurIdOf('slurStart'), xNorm: 0.16 },
          { rhythmId: rhythmIdOf('note_12'), pitchId: pitchIdOf('D5'), liftId: liftIdOf('_'), positionId: 1, articulationId: 1, slurId: slurIdOf('slurStop'), xNorm: 0.2 },
          { rhythmId: rhythmIdOf('note_12'), pitchId: pitchIdOf('E5'), liftId: liftIdOf('_'), positionId: 1, articulationId: articulationIdOf('staccato'), slurId: 1, xNorm: 0.24 },
          { rhythmId: rhythmIdOf('note_4'), pitchId: pitchIdOf('G4'), liftId: liftIdOf('_'), positionId: 1, articulationId: articulationIdOf('fermata'), slurId: 1, xNorm: 0.32 },
          { rhythmId: rhythmIdOf('note_2'), pitchId: pitchIdOf('A4'), liftId: liftIdOf('_'), positionId: 1, articulationId: articulationIdOf('breathMark'), slurId: slurIdOf('slurStart'), xNorm: 0.42 },
          { rhythmId: rhythmIdOf('barline'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.5 },
          { rhythmId: rhythmIdOf('voltaStart'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.52 },
          { rhythmId: rhythmIdOf('note_2'), pitchId: pitchIdOf('A4'), liftId: liftIdOf('_'), positionId: 1, articulationId: 1, slurId: slurIdOf('slurStop'), xNorm: 0.56 },
          { rhythmId: rhythmIdOf('note_2'), pitchId: pitchIdOf('B4'), liftId: liftIdOf('_'), positionId: 1, articulationId: articulationIdOf('trill'), slurId: 1, xNorm: 0.66 },
          { rhythmId: rhythmIdOf('repeatEnd'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.74 },
          { rhythmId: rhythmIdOf('keySignature_-4'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.78 },
          { rhythmId: rhythmIdOf('note_1'), pitchId: pitchIdOf('A4'), liftId: liftIdOf('_'), positionId: 1, articulationId: 1, slurId: 1, xNorm: 0.86 },
          { rhythmId: rhythmIdOf('bolddoublebarline'), pitchId: 0, liftId: 0, positionId: 0, articulationId: 0, slurId: 0, xNorm: 0.94 },
        ],
      },
    ],
    ocrBoxes: [
      { text: 'Lý Do Ngài Đến', xCenterNorm: 0.5, yCenterNorm: 0.05, widthNorm: 0.3, heightNorm: 0.03 },
      { text: 'Nhạc: Mẫu · Lời Việt: Ca Đoàn', xCenterNorm: 0.75, yCenterNorm: 0.08, widthNorm: 0.3, heightNorm: 0.02 },
      { text: 'Am⁹/G', xCenterNorm: 0.16, yCenterNorm: 0.16, widthNorm: 0.08, heightNorm: 0.02 },
      { text: 'E♭sus⁴', xCenterNorm: 0.86, yCenterNorm: 0.16, widthNorm: 0.08, heightNorm: 0.02 },
    ],
  });

  const s = result.score;
  assert.equal(s.title, 'Lý Do Ngài Đến');
  assert.equal(s.composer, 'Nhạc: Mẫu · Lời Việt: Ca Đoàn');
  assert.equal(s.measures.length, 3);

  const m0 = s.measures[0];
  assert.equal(m0.barlineStart, 'repeat-start');
  assert.equal(m0.entries[0].dynamic, 'mf');
  assert.equal(m0.entries[0].tuplet, 3);
  assert.equal(m0.entries[0].slur, 'start');
  assert.equal(m0.entries[0].articulation, 'accent');
  assert.equal(m0.entries[0].chord, 'Am9/G');
  assert.equal(m0.entries[1].slur, 'end');
  assert.equal(m0.entries[2].articulation, 'staccato');
  assert.equal(m0.entries[3].fermata, true);
  assert.equal(m0.entries[4].breathAfter, 'breath');
  assert.equal(m0.entries[4].tieToNext, true);

  const m1 = s.measures[1];
  assert.equal(m1.ending, '1');
  assert.equal(m1.barlineEnd, 'repeat-end');
  assert.equal(m1.entries[1].ornament, 'trill');

  const m2 = s.measures[2];
  assert.deepEqual(m2.keyChange, { fifths: -4, mode: 'major' });
  assert.equal(m2.barlineEnd, 'final');
  assert.equal(m2.entries[0].pitch?.alter, -1);
  assert.equal(m2.entries[0].chord, 'Ebsus4');
});

test('JSON, MusicXML & A4 PDF export round-trip all new musical symbols cleanly', () => {
  const richScore: Score = createScore({
    title: 'Thánh Ca Kiểm Thử',
    composer: 'Ca Đoàn',
    tempo: '♩ = 80',
    meter: '4/4',
    key: { fifths: 0, mode: 'major' },
    measures: [
      {
        section: 'ĐK',
        barlineStart: 'repeat-start',
        expression: 'Nhẹ nhàng',
        navigation: 'segno',
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 2, tuplet: 3, slur: 'start', dynamic: 'mf', hairpin: 'cresc-start', chord: 'Am9/G', lyrics: ['Chúa'] },
          { pitch: { step: 5, alter: 0 }, duration: 2, tuplet: 3 },
          { pitch: { step: 6, alter: 0 }, duration: 2, tuplet: 3, slur: 'end', articulation: 'staccato' },
          { pitch: { step: 7, alter: 0 }, duration: 4, fermata: true, ornament: 'trill', breathAfter: 'breath', lyrics: ['yêu'] },
          { pitch: { step: 7, alter: 0 }, duration: 8, hairpin: 'end', tieToNext: true, lyrics: ['con'] },
        ],
      },
      {
        keyChange: { fifths: -4, mode: 'major' },
        ending: '1',
        barlineEnd: 'repeat-end',
        navigation: 'fine',
        entries: [
          { pitch: { step: 7, alter: 0 }, duration: 8 },
          { pitch: { step: 5, alter: -1 }, duration: 8, chord: 'Ebsus4', lyrics: ['mãi.'] },
        ],
      },
    ],
  });

  assert.deepEqual(computeHairpinSpans(richScore.measures), [
    { kind: 'cresc', startMeasure: 0, startEntry: 0, endMeasure: 0, endEntry: 4 },
  ]);

  // JSON round-trip
  const jsonText = exportScoreToJson(richScore);
  const fromJson = parseJsonToScore(jsonText).score;
  assert.equal(fromJson.measures[0].barlineStart, 'repeat-start');
  assert.equal(fromJson.measures[0].navigation, 'segno');
  assert.equal(fromJson.measures[0].expression, 'Nhẹ nhàng');
  assert.equal(fromJson.measures[0].entries[0].tuplet, 3);
  assert.equal(fromJson.measures[0].entries[0].slur, 'start');
  assert.equal(fromJson.measures[0].entries[3].fermata, true);
  assert.equal(fromJson.measures[0].entries[3].ornament, 'trill');
  assert.deepEqual(fromJson.measures[1].keyChange, { fifths: -4, mode: 'major' });
  assert.equal(fromJson.measures[1].ending, '1');
  assert.equal(fromJson.measures[1].barlineEnd, 'repeat-end');

  // MusicXML round-trip
  const xml = exportScoreToMusicXml(richScore);
  assert.ok(xml.includes('<divisions>12</divisions>'));
  assert.ok(xml.includes('<actual-notes>3</actual-notes>'));
  assert.ok(xml.includes('<slur type="start"'));
  assert.ok(xml.includes('<fermata'));
  assert.ok(xml.includes('<fifths>-4</fifths>'));
  const fromXml = parseMusicXmlToScore(xml).score;
  assert.equal(fromXml.measures[0].barlineStart, 'repeat-start');
  assert.equal(fromXml.measures[0].entries[0].tuplet, 3);
  assert.equal(fromXml.measures[0].entries[0].slur, 'start');
  assert.equal(fromXml.measures[0].entries[0].dynamic, 'mf');
  assert.equal(fromXml.measures[0].entries[3].fermata, true);
  assert.equal(fromXml.measures[0].entries[3].ornament, 'trill');
  assert.equal(fromXml.measures[0].entries[3].breathAfter, 'breath');
  assert.deepEqual(fromXml.measures[1].keyChange, { fifths: -4, mode: 'major' });
  assert.equal(fromXml.measures[1].ending, '1');
  assert.equal(fromXml.measures[1].barlineEnd, 'repeat-end');
  assert.equal(fromXml.measures[1].navigation, 'fine');

  // A4 PDF HTML export with 5 bars/row and single-thread footer logo
  const html = buildPrintableSheetHtml(richScore, { measuresPerRow: 5 });
  assert.ok(html.includes('Am9/G'));
  assert.ok(html.includes('Ebsus4'));
  assert.ok(html.includes('→ Ab'));
  assert.ok(html.includes('Fine'));
  assert.ok(html.includes(BRAND_LOGO_PATH));
});
