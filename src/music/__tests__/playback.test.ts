import assert from 'node:assert/strict';
import test from 'node:test';
import { createScore } from '../../score';
import {
  buildCountInBeats,
  buildPlaybackTimeline,
  chordSymbolToMidiNotes,
  expandMeasurePlayOrder,
  samplePlaybackFrame,
  scoreHasAnyChords,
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

test('samplePlaybackFrame interpolates continuous entry progress and tracks active & next chords', () => {
  const score = createScore({
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8, chord: 'C' }, // beats 0..2
          { pitch: { step: 2, alter: 0 }, duration: 8 }, // beats 2..4
        ],
      },
      {
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 16, chord: 'G7' }, // beats 4..8
        ],
      },
    ],
  });

  assert.equal(scoreHasAnyChords(score), true);
  assert.equal(scoreHasAnyChords(createScore({ measures: [{ entries: [{ pitch: { step: 0, alter: 0 }, duration: 16 }] }] })), false);

  const tl = buildPlaybackTimeline(score, { instrument: 'piano' });

  // Beat 1.0 -> halfway through first half-note (measure 0, entry 0), active chord C, next chord G7
  const f1 = samplePlaybackFrame(tl, 1.0);
  assert.ok(f1);
  assert.equal(f1.measureIndex, 0);
  assert.equal(f1.entryIndex, 0);
  assert.ok(Math.abs(f1.entryProgress - 0.5) < 1e-4);
  assert.equal(f1.activeChordSymbol, 'C');
  assert.equal(f1.activeChordMeasureIndex, 0);
  assert.equal(f1.activeChordEntryIndex, 0);
  assert.equal(f1.nextChordSymbol, 'G7');

  // Beat 6.0 -> halfway through whole note in measure 1, active chord G7, next chord null
  const f2 = samplePlaybackFrame(tl, 6.0);
  assert.ok(f2);
  assert.equal(f2.measureIndex, 1);
  assert.equal(f2.entryIndex, 0);
  assert.ok(Math.abs(f2.entryProgress - 0.5) < 1e-4);
  assert.equal(f2.activeChordSymbol, 'G7');
  assert.equal(f2.nextChordSymbol, null);
});

test('buildCountInBeats adapts count-in beats cleanly to 4/4, 3/4, 2/4, and 6/8', () => {
  const c44 = buildCountInBeats('4/4');
  assert.equal(c44.beats.length, 4);
  assert.equal(c44.totalBeats, 4);
  assert.equal(c44.beats[0].accented, true);
  assert.equal(c44.beats[1].accented, false);

  const c34 = buildCountInBeats('3/4');
  assert.equal(c34.beats.length, 3);
  assert.equal(c34.totalBeats, 3);

  const c24 = buildCountInBeats('2/4');
  assert.equal(c24.beats.length, 2);

  const c68 = buildCountInBeats('6/8');
  assert.equal(c68.beats.length, 6);
  assert.equal(c68.totalBeats, 3);
  assert.equal(c68.beats[0].accented, true);
  assert.equal(c68.beats[3].accented, true);
});

test('buildPlaybackTimeline plays exact written staff chords with distinct MIDI voicings and audible velocity', () => {
  // Parenthesized & minor-major7 chord qualities parse accurately
  assert.deepEqual(new Set(chordSymbolToMidiNotes('C(add9)').map(m => m % 12)), new Set([0, 4, 7, 2]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('Cm(maj7)').map(m => m % 12)), new Set([0, 3, 7, 11]));
  assert.deepEqual(new Set(chordSymbolToMidiNotes('G(sus4)').map(m => m % 12)), new Set([7, 0, 2]));

  const score = createScore({
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8, chord: 'C' },
          { pitch: { step: 2, alter: 0 }, duration: 8, chord: 'Am' },
        ],
      },
      {
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8, chord: 'F' },
          { pitch: { step: 4, alter: 0 }, duration: 8, chord: 'G/B' },
        ],
      },
    ],
  });

  for (const instrument of ['piano', 'organ', 'guitar'] as const) {
    const tl = buildPlaybackTimeline(score, { instrument });
    const chordEvents = tl.events.filter(e => e.kind === 'chord');
    assert.ok(chordEvents.length >= 4, `expected >= 4 chord events for ${instrument}`);

    // Verify all 4 written chord symbols appear in order with distinct pitch-class sets
    const bySymbol = new Map<string, Set<number>>();
    for (const ev of chordEvents) {
      assert.ok(
        ev.velocity >= 0.45,
        `chord velocity for ${instrument} (${ev.symbol}) should be >= 0.45, got ${ev.velocity}`,
      );
      if (!bySymbol.has(ev.symbol)) {
        bySymbol.set(ev.symbol, new Set(ev.midis.map(m => m % 12)));
      }
    }
    assert.deepEqual(Array.from(bySymbol.keys()), ['C', 'Am', 'F', 'G/B']);
    assert.deepEqual(bySymbol.get('C'), new Set([0, 4, 7]));
    assert.deepEqual(bySymbol.get('Am'), new Set([9, 0, 4]));
    assert.deepEqual(bySymbol.get('F'), new Set([5, 9, 0]));
    assert.deepEqual(bySymbol.get('G/B'), new Set([7, 11, 2]));
  }
});

test('arpeggio style spreads a chord into single notes over time, starting on the bass', () => {
  const score = createScore({
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 16, chord: 'C' },
        ],
      },
    ],
  });
  const block = buildPlaybackTimeline(score, { instrument: 'piano' });
  const arp = buildPlaybackTimeline(score, { instrument: 'piano', accompanimentStyle: 'arpeggio' });
  const chords = arp.events.filter(e => e.kind === 'chord');
  assert.ok(chords.length >= 6);
  assert.ok(chords.every(e => e.kind === 'chord' && e.midis.length === 1));
  const times = chords.map(e => e.startBeat);
  assert.equal(new Set(times).size, times.length);
  assert.ok(block.events.some(e => e.kind === 'chord' && e.midis.length > 1));
  const first = chords[0];
  assert.ok(first.kind === 'chord' && first.midis[0] % 12 === 0);
});
