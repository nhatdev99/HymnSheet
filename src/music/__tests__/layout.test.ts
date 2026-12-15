import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMeasureMetrics,
  createScore,
  estimateTextWidth,
  layoutPositionsForWidth,
  packMeasuresIntoRows,
  resolveLyricFontSize,
  resolveStepPx,
} from '../../score';
import { buildPrintableSheetHtml } from '../pdfHtmlExport';

test('elastic layout prevents overlapping Vietnamese lyrics on dense eighth/sixteenth measures', () => {
  const score = createScore({
    title: 'Lý Do Ngài Đến',
    meter: '4/4',
    pickup: true,
    measures: [
      // Pickup bar (2 notes only)
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 2, lyrics: ['Ngày'] },
          { pitch: { step: 1, alter: 0 }, duration: 2, lyrics: ['xưa'] },
        ],
      },
      // Dense 8-note bar with Vietnamese lyrics
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['còn'] },
          { pitch: { step: 3, alter: 0 }, duration: 2, lyrics: ['thơ,'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['tôi'] },
          { pitch: { step: 5, alter: 0 }, duration: 2, lyrics: ['mơ'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['đến'] },
          { pitch: { step: 3, alter: 0 }, duration: 2, lyrics: ['Giáng'] },
          { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['Sinh'] },
          { pitch: { step: 0, alter: 0 }, duration: 2, tieToNext: true, lyrics: ['đến'] },
        ],
      },
      // Sparse final bar (1 whole note)
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 16, lyrics: ['thương.'] },
        ],
      },
    ],
  });

  const pickupMetrics = computeMeasureMetrics(score, 0, {
    showClef: true,
    showKeySignature: true,
    showMeter: true,
    showChords: true,
    showLyrics: true,
    stepPx: 5,
    lyricFontSize: 11,
    chordFontSize: 11.5,
    isLastInScore: false,
  });

  const denseMetrics = computeMeasureMetrics(score, 1, {
    showClef: false,
    showKeySignature: false,
    showMeter: false,
    showChords: true,
    showLyrics: true,
    stepPx: 5,
    lyricFontSize: 11,
    chordFontSize: 11.5,
    isLastInScore: false,
  });

  // Dense 8-note bar must claim significantly more width than 2-note pickup bar!
  assert.ok(denseMetrics.minWidth > pickupMetrics.minWidth * 1.4);

  // Every pair of adjacent lyrics inside the dense bar must have strictly non-overlapping spacing
  const xs = layoutPositionsForWidth(denseMetrics, denseMetrics.minWidth);
  const words = ['còn', 'thơ,', 'tôi', 'mơ', 'đến', 'Giáng', 'Sinh', 'đến'];
  for (let i = 1; i < xs.length; i++) {
    const prevHalf = estimateTextWidth(words[i - 1], 11) / 2;
    const currHalf = estimateTextWidth(words[i], 11) / 2;
    assert.ok(
      xs[i] - xs[i - 1] >= prevHalf + currHalf,
      `Expected lyric gap ${xs[i] - xs[i - 1]} >= ${prevHalf + currHalf} between ${words[i - 1]} and ${words[i]}`,
    );
  }
});

test('packMeasuresIntoRows adapts cleanly between auto wrapping and fixed N bars per row', () => {
  const score = createScore({
    pickup: true,
    measures: [
      { entries: [{ pitch: { step: 0, alter: 0 }, duration: 2, lyrics: ['Ngày'] }, { pitch: { step: 1, alter: 0 }, duration: 2, lyrics: ['xưa'] }] },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['còn'] },
          { pitch: { step: 3, alter: 0 }, duration: 2, lyrics: ['thơ,'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['tôi'] },
          { pitch: { step: 5, alter: 0 }, duration: 2, lyrics: ['mơ'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['đến'] },
          { pitch: { step: 3, alter: 0 }, duration: 2, lyrics: ['Giáng'] },
          { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['Sinh.'] },
        ],
      },
      { entries: [{ pitch: { step: 4, alter: 0 }, duration: 8, lyrics: ['Hạnh'] }, { pitch: { step: 5, alter: 0 }, duration: 8, lyrics: ['phúc'] }] },
      { entries: [{ pitch: { step: 7, alter: 0 }, duration: 16, lyrics: ['thương.'] }] },
    ],
  });

  // Phone width ~350px in auto mode: should pack cleanly without horizontal scroll
  const autoPhone = packMeasuresIntoRows(score, 350, 'auto', {
    scale: 'normal',
    showChords: true,
    showLyrics: true,
  });
  assert.equal(autoPhone.needsHorizontalScroll, false);
  assert.ok(autoPhone.rows.length >= 2);
  const allIndices = autoPhone.rows.flatMap(r => r.measureIndices);
  assert.deepEqual(allIndices, [0, 1, 2, 3]);

  // Fixed 4 bars/row on phone ~350px: keeps exact 4 bars in 1 row and enables horizontal scroll
  const fixedFour = packMeasuresIntoRows(score, 350, 4, {
    scale: 'normal',
    showChords: true,
    showLyrics: true,
  });
  assert.equal(fixedFour.rows.length, 1);
  assert.deepEqual(fixedFour.rows[0].measureIndices, [0, 1, 2, 3]);
  assert.equal(fixedFour.needsHorizontalScroll, true);
  assert.ok(fixedFour.contentWidth > 350);
});

test('staffScale scales stepPx and lyricFontSize monotonically and PDF HTML stays NaN-free', () => {
  const pStep = resolveStepPx('pdf', 390);
  const cStep = resolveStepPx('compact', 390);
  const nStep = resolveStepPx('normal', 390);
  const lStep = resolveStepPx('large', 390);
  assert.ok(pStep < cStep && cStep < nStep && nStep < lStep);

  const pLyric = resolveLyricFontSize('pdf', 390);
  const cLyric = resolveLyricFontSize('compact', 390);
  const nLyric = resolveLyricFontSize('normal', 390);
  const lLyric = resolveLyricFontSize('large', 390);
  assert.ok(pLyric < cLyric && cLyric < nLyric && nLyric < lLyric);

  const score = createScore({
    title: 'Kiểm thử PDF đàn hồi',
    pickup: true,
    measures: [
      { entries: [{ pitch: { step: 0, alter: 0 }, duration: 2, lyrics: ['Ngày'] }, { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['xưa'] }] },
      { entries: [{ pitch: { step: 4, alter: 0 }, duration: 4, tieToNext: true, lyrics: ['chính'] }, { pitch: { step: 4, alter: 0 }, duration: 8, dotted: true }] },
    ],
  });
  const html = buildPrintableSheetHtml(score, { measuresPerRow: 3 });
  assert.ok(!html.includes('NaN'));
  assert.ok(html.includes('Ngày'));
  assert.ok(html.includes('chính'));
});

test('fitToWidth shrinks dense 11-note Vietnamese measures to fit 370px screen with readable lyrics', () => {
  const denseScore = createScore({
    title: 'Lý Do Ngài Đến',
    meter: '4/4',
    pickup: true,
    measures: [
      {
        entries: [
          { pitch: { step: 0, alter: 0 }, duration: 1, lyrics: ['Ngày'] },
          { pitch: { step: 1, alter: 0 }, duration: 1, lyrics: ['xưa'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 1, chord: 'C', lyrics: ['còn'] },
          { pitch: { step: 3, alter: 0 }, duration: 1, lyrics: ['thơ,'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['tôi'] },
          { pitch: { step: 5, alter: 0 }, duration: 2, lyrics: ['thầm'] },
          { pitch: { step: 4, alter: 0 }, duration: 2, lyrics: ['mơ'] },
          { pitch: { step: 3, alter: 0 }, duration: 2, lyrics: ['đến'] },
          { pitch: { step: 2, alter: 0 }, duration: 2, lyrics: ['đêm'] },
          { pitch: { step: 1, alter: 0 }, duration: 2, lyrics: ['Giáng'] },
          { pitch: { step: 0, alter: 0 }, duration: 2, lyrics: ['Sinh'] },
        ],
      },
      {
        entries: [
          { pitch: { step: 2, alter: 0 }, duration: 4, chord: 'Dm', lyrics: ['quà'] },
          { pitch: { step: 4, alter: 0 }, duration: 4, lyrics: ['bé'] },
          { pitch: { step: 3, alter: 0 }, duration: 4, lyrics: ['xinh'] },
          { pitch: { step: 2, alter: 0 }, duration: 4, lyrics: ['dễ'] },
        ],
      },
    ],
  });

  // Both 'auto' and fixed 3-bars/row must fit inside 370px without horizontal overflow
  const fitAuto = packMeasuresIntoRows(denseScore, 370, 'auto', {
    scale: 'normal',
    showChords: true,
    showLyrics: true,
    fitToWidth: true,
  });
  assert.equal(fitAuto.needsHorizontalScroll, false);
  assert.equal(fitAuto.contentWidth, 370);
  assert.ok(fitAuto.lyricFontSize >= 8.2);

  const fitThree = packMeasuresIntoRows(denseScore, 370, 3, {
    scale: 'normal',
    showChords: true,
    showLyrics: true,
    fitToWidth: true,
  });
  assert.equal(fitThree.needsHorizontalScroll, false);
  assert.equal(fitThree.contentWidth, 370);
  assert.equal(fitThree.rows.length, 1);
  assert.ok(fitThree.stepPx < resolveStepPx('normal', 370));
  assert.ok(fitThree.lyricFontSize >= 8.2);
});
