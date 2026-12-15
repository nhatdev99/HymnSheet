import assert from 'node:assert/strict';
import test from 'node:test';
import { createScore } from '../../score';
import {
  buildPlaybackTimeline,
  chordSymbolToMidiNotes,
  expandMeasurePlayOrder,
} from '../playback';

test('chordSymbolToMidiNotes voices standard, extended, and slash bass chords cleanly', () => {
  const cMaj = chordSymbolToMidiNotes('C');
  assert.ok(cMaj.length >= 4);
  assert.equal(cMaj[0] % 12, 0); // C bass
  assert.ok(cMaj[0] >= 40 && cMaj[0] <= 51);
  // Contains C, E, G pitch classes
  const cPcs = new Set(cMaj.map(m => m % 12));
  assert.deepEqual(cPcs, new Set([0, 4, 7]));

  // Slash chord G/B must have B in the bass and G, B, D in the voicing
  const gOverB = chordSymbolToMidiNotes('G/B');
  assert.equal(gOverB[0] % 12, 11); // B bass
  const gPcs = new Set(gOverB.map(m => m % 12));
  assert.deepEqual(gPcs, new Set([7, 11, 2]));

  // Extended slash chord D7/F#
  const d7OverFSharp = chordSymbolToMidiNotes('D7/F#');
  assert.equal(d7OverFSharp[0] % 12, 6); // F# bass
  const d7Pcs = new Set(d7OverFSharp.map(m => m % 12));
  assert.deepEqual(d7Pcs, new Set([2, 6, 9, 0]));

  // Half-diminished Bm7b5, F#dim7, Cmaj7, Gsus4, Cadd9
  assert.deepEqual(new Set(chordSymbolToMidiNotes('Bm7b5').map(m => m % 12)), new Set([11, 2, 5, 9]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('F#dim7').map(m => m % 12)), new Set([6, 9, 0, 3]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('Cmaj7').map(m => m % 12)), new Set([0, 4, 7, 11]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('Gsus4').map(m => m % 12)), new Set([7, 0, 2]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('Cadd9').map(m => m % 12)), new Set([0, 4, 7, 2]));
});

test('expandMeasurePlayOrder handles repeat barlines, 1st/2nd endings, D.C. al Fine, and D.S. al Coda', () => {
  // Repeat with 1st and 2nd ending: bar0 |: bar1 | [1. bar2 :| [2. bar3
  const voltaOrder = expandMeasurePlayOrder([
    { entries: [] },
    { barlineStart: 'repeat-start', entries: [] },
    { ending: '1', barlineEnd: 'repeat-end', entries: [] },
    { ending: '2', entries: [] },
  ]);
  assert.deepEqual(voltaOrder, [0, 1, 2, 1, 3]);

  // D.C. al Fine: 0 -> 1(Fine) -> 2(D.C. al Fine) -> 0 -> 1(stop!)
  const dcOrder = expandMeasurePlayOrder([
    { entries: [] },
    { navigation: 'fine', entries: [] },
    { navigation: 'dc-al-fine', entries: [] },
  ]);
  assert.deepEqual(dcOrder, [0, 1, 2, 0, 1]);

  // D.S. al Coda: 0 -> 1(Segno) -> 2(To Coda) -> 3(D.S. al Coda) -> 1 -> 2(jump!) -> 4(Coda)
  const dsCodaOrder = expandMeasurePlayOrder([
    { entries: [] },
    { navigation: 'segno', entries: [] },
    { navigation: 'to-coda', entries: [] },
    { navigation: 'ds-al-coda', entries: [] },
    { navigation: 'coda', entries: [] },
  ]);
  assert.deepEqual(dsCodaOrder, [0, 1, 2, 3, 1, 2, 4]);
});

test('buildPlaybackTimeline merges cross-barline ties while keeping cursor events for every entry', () => {
  const score = createScore({
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8, chord: 'C' }, // C4 half (2 beats)
          { pitch: { step: 4, alter: 0 }, duration: 8, tieToNext: true }, // G4 half tied to bar 2
        ],
      },
      {
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 8 }, // G4 half continuation (2 beats)
          { pitch: { step: 2, alter: 0 }, duration: 4, articulation: 'staccato' }, // E4 staccato
          { pitch: { step: 0, alter: 0 }, duration: 4, fermata: true }, // C4 fermata (1.6x)
        ],
      },
    ],
  });

  const timeline = buildPlaybackTimeline(score, { instrument: 'organ' });
  const melodies = timeline.events.filter(e => e.kind === 'melody');
  const cursors = timeline.events.filter(e => e.kind === 'cursor');

  // 5 total entries -> 5 cursor events, but only 4 melody attacks (the tied G4 is merged!)
  assert.equal(cursors.length, 5);
  assert.equal(melodies.length, 4);

  // Tied G4 starts at beat 2 and sustains ~3.84 beats (2 + 2*0.92) across the barline
  const tiedG4 = melodies[1];
  assert.equal(tiedG4.startBeat, 2);
  assert.ok(tiedG4.durationBeats > 3.5, `expected tied G4 duration > 3.5, got ${tiedG4.durationBeats}`);

  // Staccato E4 has shortened sounding length (~0.48 beats)
  const staccatoE4 = melodies[2];
  assert.ok(staccatoE4.durationBeats <= 0.55);

  // Fermata C4 extends ~1.6 beats
  const fermataC4 = melodies[3];
  assert.ok(fermataC4.durationBeats >= 1.5);
});

test('accompaniment patterns adapt per instrument (Organ sustained, Piano pulsed, Guitar rolled strum) and respect loopRange', () => {
  const score = createScore({
    meter: '3/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8, dotted: true, chord: 'C' }, // dotted half = 3 beats
        ],
      },
      {
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8, dotted: true, chord: 'F' },
        ],
      },
      {
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 8, dotted: true, chord: 'G7' },
        ],
      },
    ],
  });

  const organTl = buildPlaybackTimeline(score, { instrument: 'organ' });
  const pianoTl = buildPlaybackTimeline(score, { instrument: 'piano' });
  const guitarTl = buildPlaybackTimeline(score, { instrument: 'guitar' });

  const organChords = organTl.events.filter(e => e.kind === 'chord');
  const pianoChords = pianoTl.events.filter(e => e.kind === 'chord');
  const guitarChords = guitarTl.events.filter(e => e.kind === 'chord');

  // Organ: 1 smooth sustained chord per bar (3 total)
  assert.equal(organChords.length, 3);
  assert.equal(organChords[0].strumMs, 0);

  // Piano 3/4 waltz: 3 pulses per bar (9 total)
  assert.equal(pianoChords.length, 9);

  // Guitar: rolled strum (strumMs > 0)
  assert.ok(guitarChords.length >= 3);
  assert.ok(guitarChords[0].strumMs >= 14);

  // Metronome clicks in 3/4: 3 beats per bar (9 total), beat 1 accented
  const clicks = pianoTl.events.filter(e => e.kind === 'click');
  assert.equal(clicks.length, 9);
  assert.equal(clicks[0].accented, true);
  assert.equal(clicks[1].accented, false);
  assert.equal(clicks[3].accented, true);

  // Loop range measures 1..2 only includes bars 1 and 2 (6 beats total)
  const loopTl = buildPlaybackTimeline(score, {
    instrument: 'piano',
    loopRange: { startMeasure: 1, endMeasure: 2 },
  });
  assert.deepEqual(loopTl.playOrder, [1, 2]);
  assert.equal(loopTl.totalBeats, 6);
});
