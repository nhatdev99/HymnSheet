import assert from 'node:assert/strict';
import test from 'node:test';
import { createScore } from '../../score';
import {
  applySuggestedChords,
  buildChordSlots,
  describeMeasureHarmonyContext,
  suggestChordsForMeasure,
  suggestChordsForScore,
} from '../chords';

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

test('explicit dynamics (p vs ff / ĐK) shift chord voicings from soft colors to strong full chords', () => {
  const makePhrase = (dynamic: 'p' | 'ff', section?: string) =>
    createScore({
      key: { fifths: 0, mode: 'major' },
      meter: '4/4',
      measures: [
        {
          section,
          entries: [
            { pitch: { step: 2, alter: 0 }, duration: 8, dynamic }, // E4
            { pitch: { step: 4, alter: 0 }, duration: 8 }, // G4
          ],
        },
        {
          entries: [
            { pitch: { step: 5, alter: 0 }, duration: 8 }, // A4
            { pitch: { step: 7, alter: 0 }, duration: 8 }, // C5
          ],
        },
        {
          entries: [
            { pitch: { step: 1, alter: 0 }, duration: 8 }, // D4
            { pitch: { step: 5, alter: 0 }, duration: 8 }, // A4
          ],
        },
        {
          entries: [
            { pitch: { step: 0, alter: 0 }, duration: 16 }, // C4
          ],
        },
      ],
    });

  const softScore = makePhrase('p', 'PK 1');
  const loudScore = makePhrase('ff', 'ĐK');

  const softSlots = buildChordSlots(softScore, '1-per-bar');
  const loudSlots = buildChordSlots(loudScore, '1-per-bar');
  assert.ok(softSlots[0].intensity <= 0.4, `expected soft intensity <= 0.4, got ${softSlots[0].intensity}`);
  assert.ok(loudSlots[0].intensity >= 0.8, `expected loud intensity >= 0.8, got ${loudSlots[0].intensity}`);
  assert.equal(softSlots[0].intensitySource, 'explicit');
  assert.equal(loudSlots[0].intensitySource, 'explicit');

  const softRes = suggestChordsForScore(softScore, 'expressive', '1-per-bar');
  const loudRes = suggestChordsForScore(loudScore, 'expressive', '1-per-bar');

  // Bar 2 (A4 - C5): soft favors Fmaj7 / Am7; loud favors strong F / Am
  // Bar 3 (D4 - A4): soft favors Dm7; loud favors Dm / F / G
  const softJoined = softRes.map(r => r.best.symbol).join(' ');
  const loudJoined = loudRes.map(r => r.best.symbol).join(' ');
  assert.notEqual(softJoined, loudJoined, `expected different expressive voicings for p (${softJoined}) vs ff (${loudJoined})`);

  // Soft reason mentions dynamic p, loud reason mentions ff
  assert.match(softRes[0].best.reason, /\(p\)/);
  assert.match(loudRes[0].best.reason, /\(ff\)/);
  assert.match(describeMeasureHarmonyContext(softScore, 0), /Cường độ nhẹ \(p\)/);
  assert.match(describeMeasureHarmonyContext(loudScore, 0), /Cường độ mạnh \(ff\)/);
});

test('inferred intensity distinguishes low calm verse from high leaping climax without explicit dynamics', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        // Calm low half-notes: C4 -> D4
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8 },
          { pitch: { step: 1, alter: 0 }, duration: 8 },
        ],
      },
      {
        // Still low calm whole note: C4
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16 }],
      },
      {
        // Dramatic upward leap to high register + dense eighth notes + accent: G4 -> E5 -> F5 -> E5 -> D5 -> C5
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 4 },
          { pitch: { step: 9, alter: 0 }, duration: 2, articulation: 'accent' }, // E5 (leap +9 semitones)
          { pitch: { step: 10, alter: 0 }, duration: 2 }, // F5
          { pitch: { step: 9, alter: 0 }, duration: 2 }, // E5
          { pitch: { step: 8, alter: 0 }, duration: 2 }, // D5
          { pitch: { step: 7, alter: 0 }, duration: 4, fermata: true }, // C5
        ],
      },
      {
        entries: [{ pitch: { step: 7, alter: 0 }, duration: 16 }],
      },
    ],
  });

  const slots = buildChordSlots(score, '1-per-bar');
  assert.equal(slots[0].intensitySource, 'inferred');
  assert.equal(slots[2].intensitySource, 'inferred');
  assert.ok(
    slots[2].intensity > slots[0].intensity + 0.25,
    `expected climax bar intensity (${slots[2].intensity}) significantly higher than calm bar (${slots[0].intensity})`,
  );
  assert.ok(slots[2].registerNorm >= 0.75, `expected high registerNorm >= 0.75, got ${slots[2].registerNorm}`);

  const calmDesc = describeMeasureHarmonyContext(score, 0);
  const climaxDesc = describeMeasureHarmonyContext(score, 2);
  assert.match(calmDesc, /êm dịu|vùng trầm/);
  assert.match(climaxDesc, /mạnh mẽ|vùng cao/);
});

test('passing eighth note does not break tonic harmony, while fermata/accented pitch drives chord choice', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        // C4 (quarter) - D4 (1/8 passing) - E4 (1/8) - G4 (half) -> clearly C Major!
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4 },
          { pitch: { step: 1, alter: 0 }, duration: 2 }, // D4 passing between C4 and E4
          { pitch: { step: 2, alter: 0 }, duration: 2 },
          { pitch: { step: 4, alter: 0 }, duration: 8 },
        ],
      },
      {
        // Strong accented + fermata A4 - F4 -> clearly subdominant (F or Dm)
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8, articulation: 'accent', fermata: true }, // F4
          { pitch: { step: 5, alter: 0 }, duration: 8 }, // A4
        ],
      },
    ],
  });

  const slots = buildChordSlots(score, '1-per-bar');
  const d4Note = slots[0].notes.find(n => n.entryIndex === 1);
  assert.equal(d4Note?.isPassing, true, 'D4 stepwise 1/8 between C4 and E4 should be tagged as passing tone');

  const res = suggestChordsForScore(score, 'basic', '1-per-bar');
  assert.equal(res[0].best.symbol, 'C');
  assert.equal(res[1].best.symbol, 'F');
});

test('chromatic melody notes trigger secondary dominants (D7, E7, C7) across all styles and dim7 in rich', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8 }, // C4
          { pitch: { step: 2, alter: 0 }, duration: 8 }, // E4
        ],
      },
      {
        // Chromatic F#4 leading to G4 -> should trigger D7 (V7/V) even in 'basic'!
        entries: [
          { pitch: { step: 1, alter: 0 }, duration: 4 }, // D4
          { pitch: { step: 3, alter: 1 }, duration: 8 }, // F#4
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // A4
        ],
      },
      {
        entries: [
          { pitch: { step: 4, alter: 0 }, duration: 8 }, // G4
          { pitch: { step: 6, alter: 0 }, duration: 8 }, // B4
        ],
      },
      {
        // Chromatic G#4 leading to A4 -> should trigger E7 (V7/vi)!
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 4 }, // E4
          { pitch: { step: 4, alter: 1 }, duration: 8 }, // G#4
          { pitch: { step: 6, alter: 0 }, duration: 4 }, // B4
        ],
      },
      {
        entries: [
          { pitch: { step: 5, alter: 0 }, duration: 16 }, // A4
        ],
      },
      {
        // Chromatic Bb4 leading to A4/F4 -> should trigger C7 (V7/IV)
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 4 }, // E4
          { pitch: { step: 6, alter: -1 }, duration: 8 }, // Bb4
          { pitch: { step: 4, alter: 0 }, duration: 4 }, // G4
        ],
      },
      {
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8 }, // F4
          { pitch: { step: 5, alter: 0 }, duration: 8 }, // A4
        ],
      },
      {
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16 }], // C4
      },
    ],
  });

  for (const style of ['basic', 'expressive'] as const) {
    const res = suggestChordsForScore(score, style, '1-per-bar');
    assert.equal(res[1].best.symbol, 'D7', `style=${style}: F#4 bar should choose D7, got ${res[1].best.symbol}`);
    assert.match(res[1].best.reason, /F#4/);
    assert.equal(res[3].best.symbol, 'E7', `style=${style}: G#4 bar should choose E7, got ${res[3].best.symbol}`);
    assert.equal(res[5].best.symbol, 'C7', `style=${style}: Bb4 bar should choose C7, got ${res[5].best.symbol}`);
  }

  // Rich mode exposes passing dim7 when melody emphasizes F#4 - A4 - C5 - Eb5
  const dimScore = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      { entries: [{ pitch: { step: 3, alter: 0 }, duration: 16 }] }, // F4
      {
        entries: [
          { pitch: { step: 3, alter: 1 }, duration: 4 }, // F#4
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // A4
          { pitch: { step: 7, alter: 0 }, duration: 4 }, // C5
          { pitch: { step: 9, alter: -1 }, duration: 4 }, // Eb5
        ],
      },
      { entries: [{ pitch: { step: 4, alter: 0 }, duration: 16 }] }, // G4
    ],
  });
  const richAlts = suggestChordsForMeasure(dimScore, 1, 'rich', '1-per-bar');
  assert.ok(
    richAlts.some(c => c.symbol === 'F#dim7'),
    `expected F#dim7 in rich suggestions, got ${richAlts.map(c => c.symbol).join(', ')}`,
  );
});

test('adaptive auto density collapses static bars to 1 chord and splits harmonically active bars cleanly', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        // Static tonic bar: C4 - E4 - G4 - C5 -> should collapse to 1 chord!
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4 },
          { pitch: { step: 2, alter: 0 }, duration: 4 },
          { pitch: { step: 4, alter: 0 }, duration: 4 },
          { pitch: { step: 7, alter: 0 }, duration: 4 },
        ],
      },
      {
        // Clearly 2 harmonies inside 1 bar: F4 - A4 (beats 1-2) then G4 - B4 (beats 3-4)
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 4 }, // F4
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // A4
          { pitch: { step: 4, alter: 0 }, duration: 4 }, // G4
          { pitch: { step: 6, alter: 0 }, duration: 4 }, // B4
        ],
      },
      {
        // Static resolution bar: C4 whole note
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16 }],
      },
    ],
  });

  const autoRes = suggestChordsForScore(score, 'expressive', 'auto');
  const bar0 = autoRes.filter(r => r.measureIndex === 0);
  const bar1 = autoRes.filter(r => r.measureIndex === 1);
  const bar2 = autoRes.filter(r => r.measureIndex === 2);

  assert.equal(bar0.length, 1, `static bar 0 should collapse to 1 chord, got ${bar0.map(r => r.best.symbol).join(', ')}`);
  assert.ok(bar1.length >= 2, `active bar 1 (F-A then G-B) should split into >= 2 chords, got ${bar1.map(r => r.best.symbol).join(', ')}`);
  assert.equal(bar2.length, 1);

  // Verify no consecutive identical chords inside any single measure
  for (let i = 1; i < autoRes.length; i++) {
    if (autoRes[i].measureIndex === autoRes[i - 1].measureIndex) {
      assert.notEqual(autoRes[i].best.symbol, autoRes[i - 1].best.symbol);
    }
  }
});

test('mid-song keyChange (C Major -> Eb Major) switches harmonic candidates to the new local key', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8 }, // C4
          { pitch: { step: 4, alter: 0 }, duration: 8 }, // G4
        ],
      },
      {
        // Pre-modulation measure with Bb4 - F4 (V of Eb Major!)
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8 }, // F4
          { pitch: { step: 6, alter: -1 }, duration: 8 }, // Bb4
        ],
      },
      {
        keyChange: { fifths: -3, mode: 'major' }, // Eb Major
        entries: [
          { pitch: { step: 2, alter: -1 }, duration: 8 }, // Eb4
          { pitch: { step: 4, alter: 0 }, duration: 8 }, // G4
        ],
      },
      {
        entries: [
          { pitch: { step: 5, alter: -1 }, duration: 8 }, // Ab4
          { pitch: { step: 7, alter: 0 }, duration: 8 }, // C5
        ],
      },
      {
        entries: [
          { pitch: { step: 6, alter: -1 }, duration: 8 }, // Bb4
          { pitch: { step: 8, alter: 0 }, duration: 8 }, // D5
        ],
      },
      {
        entries: [{ pitch: { step: 2, alter: -1 }, duration: 16 }], // Eb4
      },
    ],
  });

  const res = suggestChordsForScore(score, 'basic', '1-per-bar');
  assert.equal(res[0].best.symbol, 'C');
  assert.equal(res[2].best.symbol, 'Eb');
  assert.equal(res[3].best.symbol, 'Ab');
  assert.ok(res[4].best.symbol === 'Bb' || res[4].best.symbol === 'Bb7');
  assert.equal(res[5].best.symbol, 'Eb');
  assert.match(describeMeasureHarmonyContext(score, 1), /chuẩn bị đổi giọng/);
});

test('pickup bar is skipped and repeated phrases stay consistent in basic mode', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    pickup: true,
    measures: [
      {
        // Short 1-beat pickup bar (4 ticks < 8)
        entries: [{ pitch: { step: 4, alter: 0 }, duration: 4 }],
      },
      {
        // Phrase A bar 1
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8 },
          { pitch: { step: 2, alter: 0 }, duration: 8 },
        ],
      },
      {
        // Phrase A bar 2
        entries: [
          { pitch: { step: 3, alter: 0 }, duration: 8 },
          { pitch: { step: 5, alter: 0 }, duration: 8 },
        ],
      },
      {
        // Repeated Phrase A bar 1 (identical melody)
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 8 },
          { pitch: { step: 2, alter: 0 }, duration: 8 },
        ],
      },
      {
        entries: [{ pitch: { step: 0, alter: 0 }, duration: 16 }],
      },
    ],
  });

  const basic = suggestChordsForScore(score, 'basic', '1-per-bar');
  // Pickup bar (measure 0) must NOT receive a chord
  assert.equal(basic.some(r => r.measureIndex === 0), false);
  const m1 = basic.find(r => r.measureIndex === 1);
  const m3 = basic.find(r => r.measureIndex === 3);
  assert.ok(m1 && m3);
  assert.equal(m1.best.symbol, m3.best.symbol, 'basic mode should keep repeated melodic bar consistent');

  const applied = applySuggestedChords(score, { style: 'basic', density: '1-per-bar', overwriteExisting: true });
  assert.equal(applied.score.measures[0].entries[0].chord, undefined);
  assert.ok(applied.score.measures[1].entries[0].chord);
});

test('per-note targetEntryIndex suggests beat-specific Top 3 chords inside a measure', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'major' },
    meter: '4/4',
    measures: [
      {
        // Beat 1-2: C4 - E4 (tonic), Beat 3-4: F4 - A4 (subdominant)
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 4 }, // idx 0: C4
          { pitch: { step: 2, alter: 0 }, duration: 4 }, // idx 1: E4
          { pitch: { step: 3, alter: 0 }, duration: 4 }, // idx 2: F4
          { pitch: { step: 5, alter: 0 }, duration: 4 }, // idx 3: A4
        ],
      },
      {
        entries: [{ pitch: { step: 4, alter: 0 }, duration: 16 }], // G4
      },
    ],
  });

  const beat1Suggestions = suggestChordsForMeasure(score, 0, 'basic', 'auto', 0);
  const beat3Suggestions = suggestChordsForMeasure(score, 0, 'basic', 'auto', 2);

  assert.equal(beat1Suggestions.length, 3);
  assert.equal(beat3Suggestions.length, 3);
  assert.equal(beat1Suggestions[0].symbol, 'C');
  assert.ok(
    beat3Suggestions[0].symbol === 'F' || beat3Suggestions[0].symbol === 'Dm',
    `expected F or Dm on beat 3 (F4-A4), got ${beat3Suggestions[0].symbol}`,
  );
});

test('minor key harmony supports harmonic leading tone (G# -> E7 -> Am)', () => {
  const score = createScore({
    key: { fifths: 0, mode: 'minor' }, // A Minor
    meter: '4/4',
    measures: [
      {
        entries: [
          { pitch: { step: 5, alter: 0 }, duration: 8 }, // A4
          { pitch: { step: 7, alter: 0 }, duration: 8 }, // C5
        ],
      },
      {
        entries: [
          { pitch: { step: 1, alter: 0 }, duration: 8 }, // D4
          { pitch: { step: 3, alter: 0 }, duration: 8 }, // F4
        ],
      },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 8 }, // E4
          { pitch: { step: 4, alter: 1 }, duration: 8 }, // G#4
        ],
      },
      {
        entries: [{ pitch: { step: 5, alter: 0 }, duration: 16 }], // A4
      },
    ],
  });

  const res = suggestChordsForScore(score, 'basic', '1-per-bar');
  assert.equal(res[0].best.symbol, 'Am');
  assert.equal(res[1].best.symbol, 'Dm');
  assert.ok(res[2].best.symbol === 'E' || res[2].best.symbol === 'E7', `expected E or E7, got ${res[2].best.symbol}`);
  assert.equal(res[3].best.symbol, 'Am');
});
