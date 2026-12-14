import {
  computeBeamGroups,
  computeHairpinSpans,
  computeTupletBrackets,
} from './beaming';
import { computeMeasureMetrics, layoutPositionsForWidth } from './layout';
import {
  computeDisplayedAccidentals,
  effectiveKeyAtMeasure,
  FLAT_TREBLE_STEPS,
  getCarriedTiePitch,
  getMeasureSlurSegments,
  getMelismaEndIndexInMeasure,
  keyLabel,
  meterParts,
  samePitch,
  SHARP_TREBLE_STEPS,
  shortKeyLabel,
} from './theory';
import type {
  Accidental,
  Articulation,
  BarlineEnd,
  BaseDuration,
  BreathMark,
  Entry,
  NavigationMark,
  Ornament,
  Score,
} from './types';

export type PrintOptions = {
  measuresPerRow?: 2 | 3 | 4 | 5 | 6;
  showChords?: boolean;
  showLyrics?: boolean;
};

/** Continuous single-thread melody-wave double-note brand path (viewBox 0 0 128 128) */
export const BRAND_LOGO_PATH =
  'M 12 84 C 18 72, 26 73, 30 84 C 33 94, 47 95, 51 84 C 54 75, 45 69, 36 72 C 30 74, 28 80, 30 84 C 33 94, 47 95, 51 84 L 51 40 C 51 35, 54 32, 59 31 L 87 24 C 92 23, 95 26, 95 31 L 95 72 C 95 82, 83 86, 76 80 C 70 75, 73 64, 84 65 C 93 66, 98 78, 106 77 C 111 76, 114 69, 117 67';

const SVG_WIDTH = 760;
const STAFF_TOP = 64;
const STEP = 5.5;
const LYRICS_TOP = 152;
const LYRIC_ROW_H = 20;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pitchY(step: number): number {
  return STAFF_TOP + (10 - step) * STEP;
}

function renderTrebleClefSvg(x: number): string {
  const y0 = STAFF_TOP;
  return `
    <g transform="translate(${x}, ${y0 - 16}) scale(0.92)">
      <path d="M13 62 C19 62 22 57 22 52 C22 45 16 41 11 43 C6 45 5 51 8 55 C10 57 12 57 13 56 C10 54 10 49 14 48 C18 47 20 52 17 56 C14 60 7 58 5 52 C2 43 9 34 15 26 C20 19 22 11 19 5 C17 1 13 2 12 7 C11 14 14 27 16 42 L18 65 C18 71 14 74 10 73 C7 72 6 69 8 67 C10 66 12 67 12 69"
        fill="none" stroke="#172f2b" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="10.5" cy="69" r="2.2" fill="#172f2b"/>
    </g>
  `;
}

function renderAccidentalSvg(x: number, y: number, alter: Accidental): string {
  if (alter === 1) {
    return `
      <g stroke="#172f2b" stroke-linecap="round">
        <line x1="${x - 2.5}" y1="${y - 8}" x2="${x - 2.5}" y2="${y + 8}" stroke-width="1.2"/>
        <line x1="${x + 2.5}" y1="${y - 9}" x2="${x + 2.5}" y2="${y + 7}" stroke-width="1.2"/>
        <line x1="${x - 5.2}" y1="${y - 2.2}" x2="${x + 5.2}" y2="${y - 4.4}" stroke-width="2.0"/>
        <line x1="${x - 5.2}" y1="${y + 4.4}" x2="${x + 5.2}" y2="${y + 2.2}" stroke-width="2.0"/>
      </g>
    `;
  }
  if (alter === -1) {
    return `
      <g fill="none" stroke="#172f2b" stroke-linecap="round" stroke-linejoin="round">
        <line x1="${x - 2.5}" y1="${y - 12}" x2="${x - 2.5}" y2="${y + 4.5}" stroke-width="1.4"/>
        <path d="M${x - 2.5} ${y - 1.5} C${x + 2} ${y - 4.5} ${x + 5} ${y - 0.5} ${x + 3} ${y + 2.5} C${x + 1.5} ${y + 4.5} ${x - 1} ${y + 5} ${x - 2.5} ${y + 4.5}" stroke-width="1.6"/>
      </g>
    `;
  }
  return `
    <g stroke="#172f2b" stroke-linecap="round">
      <line x1="${x - 2.5}" y1="${y - 10}" x2="${x - 2.5}" y2="${y + 4}" stroke-width="1.2"/>
      <line x1="${x + 2.5}" y1="${y - 4}" x2="${x + 2.5}" y2="${y + 10}" stroke-width="1.2"/>
      <line x1="${x - 2.5}" y1="${y - 2.5}" x2="${x + 2.5}" y2="${y - 4}" stroke-width="2.0"/>
      <line x1="${x - 2.5}" y1="${y + 4}" x2="${x + 2.5}" y2="${y + 2.5}" stroke-width="2.0"/>
    </g>
  `;
}

function renderRestSvg(x: number, duration: BaseDuration, dotted?: boolean): string {
  const midY = STAFF_TOP + 22;
  let shape = '';
  if (duration === 16) {
    shape = `<rect x="${x - 5}" y="${STAFF_TOP + 11}" width="10" height="4.5" fill="#172f2b"/>`;
  } else if (duration === 8) {
    shape = `<rect x="${x - 5}" y="${STAFF_TOP + 17.5}" width="10" height="4.5" fill="#172f2b"/>`;
  } else if (duration === 4) {
    shape = `<path d="M${x - 2} ${midY - 12} L${x + 3} ${midY - 5} L${x - 2.5} ${midY + 1} L${x + 3} ${midY + 8} C${x - 1} ${midY + 6} ${x - 4} ${midY + 10} ${x} ${midY + 14}" fill="none" stroke="#172f2b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (duration === 2) {
    shape = `
      <circle cx="${x - 2.5}" cy="${midY - 5}" r="2.6" fill="#172f2b"/>
      <path d="M${x - 1} ${midY - 4} Q${x + 3} ${midY - 4} ${x + 4} ${midY - 7} L${x - 1} ${midY + 10}" fill="none" stroke="#172f2b" stroke-width="1.7" stroke-linecap="round"/>
    `;
  } else {
    shape = `
      <circle cx="${x - 2}" cy="${midY - 7}" r="2.3" fill="#172f2b"/>
      <circle cx="${x - 3.5}" cy="${midY + 1}" r="2.3" fill="#172f2b"/>
      <path d="M${x - 1} ${midY - 6} Q${x + 3} ${midY - 6} ${x + 4} ${midY - 9} L${x - 2} ${midY + 13}" fill="none" stroke="#172f2b" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M${x - 2.5} ${midY + 2} Q${x + 1.5} ${midY + 2} ${x + 2.5} ${midY - 1}" fill="none" stroke="#172f2b" stroke-width="1.6" stroke-linecap="round"/>
    `;
  }
  const dot = dotted ? `<circle cx="${x + 9}" cy="${midY - 3}" r="2.1" fill="#172f2b"/>` : '';
  return shape + dot;
}

function renderArticulationSvg(x: number, y: number, art: Articulation): string {
  switch (art) {
    case 'staccato':
      return `<circle cx="${x}" cy="${y}" r="1.9" fill="#172f2b"/>`;
    case 'tenuto':
      return `<line x1="${x - 4.5}" y1="${y}" x2="${x + 4.5}" y2="${y}" stroke="#172f2b" stroke-width="1.6" stroke-linecap="round"/>`;
    case 'accent':
      return `<path d="M${x - 4.5} ${y - 3} L${x + 4.5} ${y} L${x - 4.5} ${y + 3}" fill="none" stroke="#172f2b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'marcato':
      return `<path d="M${x - 3.5} ${y + 3.5} L${x} ${y - 4} L${x + 3.5} ${y + 3.5}" fill="none" stroke="#172f2b" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
}

function renderFermataSvg(x: number, y: number): string {
  return `
    <g>
      <path d="M${x - 7.5} ${y} A 7.5 6.5 0 0 1 ${x + 7.5} ${y}" fill="none" stroke="#172f2b" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y - 1.5}" r="1.5" fill="#172f2b"/>
    </g>
  `;
}

function renderOrnamentSvg(x: number, y: number, orn: Ornament): string {
  if (orn === 'trill') {
    return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="11" fill="#172f2b">tr</text>`;
  }
  if (orn === 'mordent') {
    return `<path d="M${x - 6} ${y - 2} L${x - 3} ${y - 5} L${x} ${y - 2} L${x + 3} ${y - 5} L${x + 6} ${y - 2}" fill="none" stroke="#172f2b" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><line x1="${x}" y1="${y - 7}" x2="${x}" y2="${y}" stroke="#172f2b" stroke-width="1"/>`;
  }
  return `<path d="M${x - 6} ${y - 1} C${x - 4} ${y - 6} ${x - 1} ${y - 6} ${x} ${y - 3} C${x + 1} ${y} ${x + 4} ${y} ${x + 6} ${y - 5}" fill="none" stroke="#172f2b" stroke-width="1.3" stroke-linecap="round"/>`;
}

function renderBreathSvg(x: number, mark: BreathMark): string {
  const y = STAFF_TOP - 3;
  if (mark === 'caesura') {
    return `
      <line x1="${x - 2}" y1="${y + 5}" x2="${x + 2}" y2="${y - 6}" stroke="#172f2b" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="${x + 1.5}" y1="${y + 5}" x2="${x + 5.5}" y2="${y - 6}" stroke="#172f2b" stroke-width="1.4" stroke-linecap="round"/>
    `;
  }
  return `<text x="${x}" y="${y + 3}" font-family="Georgia, serif" font-weight="700" font-size="15" fill="#172f2b">,</text>`;
}

function renderNavLabel(nav: NavigationMark): { text: string; alignLeft: boolean } {
  switch (nav) {
    case 'segno': return { text: '𝄋', alignLeft: true };
    case 'coda': return { text: '𝄌', alignLeft: true };
    case 'fine': return { text: 'Fine', alignLeft: false };
    case 'dc-al-fine': return { text: 'D.C. al Fine', alignLeft: false };
    case 'dc-al-coda': return { text: 'D.C. al Coda', alignLeft: false };
    case 'ds-al-fine': return { text: 'D.S. al Fine', alignLeft: false };
    case 'ds-al-coda': return { text: 'D.S. al Coda', alignLeft: false };
    case 'to-coda': return { text: 'To Coda', alignLeft: false };
  }
}

function renderNoteSvg(
  x: number,
  entry: Entry,
  displayedAcc: Accidental | null,
  isBeamed: boolean,
): string {
  if (!entry.pitch) {
    return renderRestSvg(x, entry.duration, entry.dotted);
  }

  const step = entry.pitch.step;
  const y = pitchY(step);
  const parts: string[] = [];

  // Ledger lines
  if (step <= 0) {
    for (let s = 0; s >= step; s -= 2) {
      const ly = pitchY(s);
      parts.push(`<line x1="${x - 9}" y1="${ly}" x2="${x + 9}" y2="${ly}" stroke="#172f2b" stroke-width="1.1"/>`);
    }
  } else if (step >= 12) {
    for (let s = 12; s <= step; s += 2) {
      const ly = pitchY(s);
      parts.push(`<line x1="${x - 9}" y1="${ly}" x2="${x + 9}" y2="${ly}" stroke="#172f2b" stroke-width="1.1"/>`);
    }
  }

  // Accidental
  if (displayedAcc !== null) {
    parts.push(renderAccidentalSvg(x - 12.5, y, displayedAcc));
  }

  // Notehead
  const hollow = entry.duration >= 8;
  parts.push(
    `<ellipse cx="${x}" cy="${y}" rx="5.4" ry="3.9" transform="rotate(-18 ${x} ${y})" fill="${hollow ? '#ffffff' : '#172f2b'}" stroke="#172f2b" stroke-width="${hollow ? '1.8' : '0.8'}"/>`,
  );

  // Dot
  if (entry.dotted) {
    const onLine = Math.abs(step) % 2 === 0;
    const dotY = onLine ? y - STEP * 0.55 : y;
    parts.push(`<circle cx="${x + 9}" cy="${dotY}" r="2.0" fill="#172f2b"/>`);
  }

  // Stem & Flags (unbeamed only — beamed stems & beams drawn per measure)
  if (entry.duration < 16 && !isBeamed) {
    const stemUp = step < 6;
    const stemX = stemUp ? x + 5.0 : x - 5.0;
    const stemY1 = stemUp ? y - 1 : y + 1;
    const stemY2 = stemUp ? y - 27 : y + 27;
    parts.push(`<line x1="${stemX}" y1="${stemY1}" x2="${stemX}" y2="${stemY2}" stroke="#172f2b" stroke-width="1.35"/>`);

    if (entry.duration <= 2) {
      if (stemUp) {
        parts.push(
          `<path d="M${stemX} ${stemY2} C${stemX + 8} ${stemY2 + 4} ${stemX + 9} ${stemY2 + 12} ${stemX + 4} ${stemY2 + 17}" fill="none" stroke="#172f2b" stroke-width="2.0" stroke-linecap="round"/>`,
        );
        if (entry.duration === 1) {
          parts.push(
            `<path d="M${stemX} ${stemY2 + 6} C${stemX + 8} ${stemY2 + 10} ${stemX + 9} ${stemY2 + 18} ${stemX + 4} ${stemY2 + 23}" fill="none" stroke="#172f2b" stroke-width="2.0" stroke-linecap="round"/>`,
          );
        }
      } else {
        parts.push(
          `<path d="M${stemX} ${stemY2} C${stemX + 8} ${stemY2 - 4} ${stemX + 9} ${stemY2 - 12} ${stemX + 4} ${stemY2 - 17}" fill="none" stroke="#172f2b" stroke-width="2.0" stroke-linecap="round"/>`,
        );
        if (entry.duration === 1) {
          parts.push(
            `<path d="M${stemX} ${stemY2 - 6} C${stemX + 8} ${stemY2 - 10} ${stemX + 9} ${stemY2 - 18} ${stemX + 4} ${stemY2 - 23}" fill="none" stroke="#172f2b" stroke-width="2.0" stroke-linecap="round"/>`,
          );
        }
      }
    }
  }

  return parts.join('');
}

function renderRightBarlineSvg(barEndX: number, style: BarlineEnd): string {
  const top = STAFF_TOP;
  const bot = STAFF_TOP + 8 * STEP;
  const dotY1 = STAFF_TOP + 3 * STEP;
  const dotY2 = STAFF_TOP + 5 * STEP;

  switch (style) {
    case 'double':
      return `
        <line x1="${barEndX - 4}" y1="${top}" x2="${barEndX - 4}" y2="${bot}" stroke="#172f2b" stroke-width="1.1"/>
        <line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#172f2b" stroke-width="1.1"/>
      `;
    case 'final':
      return `
        <line x1="${barEndX - 5}" y1="${top}" x2="${barEndX - 5}" y2="${bot}" stroke="#172f2b" stroke-width="1.2"/>
        <line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#172f2b" stroke-width="3.2"/>
      `;
    case 'repeat-end':
      return `
        <circle cx="${barEndX - 10}" cy="${dotY1}" r="1.8" fill="#172f2b"/>
        <circle cx="${barEndX - 10}" cy="${dotY2}" r="1.8" fill="#172f2b"/>
        <line x1="${barEndX - 5}" y1="${top}" x2="${barEndX - 5}" y2="${bot}" stroke="#172f2b" stroke-width="1.2"/>
        <line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#172f2b" stroke-width="3.2"/>
      `;
    case 'repeat-both':
      return `
        <circle cx="${barEndX - 13}" cy="${dotY1}" r="1.8" fill="#172f2b"/>
        <circle cx="${barEndX - 13}" cy="${dotY2}" r="1.8" fill="#172f2b"/>
        <line x1="${barEndX - 8}" y1="${top}" x2="${barEndX - 8}" y2="${bot}" stroke="#172f2b" stroke-width="1.1"/>
        <line x1="${barEndX - 4}" y1="${top}" x2="${barEndX - 4}" y2="${bot}" stroke="#172f2b" stroke-width="3.0"/>
        <line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#172f2b" stroke-width="1.1"/>
      `;
    case 'repeat-start':
      return `
        <line x1="${barEndX - 4}" y1="${top}" x2="${barEndX - 4}" y2="${bot}" stroke="#172f2b" stroke-width="3.0"/>
        <line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#172f2b" stroke-width="1.1"/>
      `;
    default:
      return `<line x1="${barEndX}" y1="${top}" x2="${barEndX}" y2="${bot}" stroke="#4e635d" stroke-width="1.1"/>`;
  }
}

function renderSystemRowSvg(
  score: Score,
  rowIndices: number[],
  showChords: boolean,
  showLyrics: boolean,
): string {
  const visibleVerses = showLyrics ? Math.max(1, Math.min(4, score.verseCount)) : 0;
  const svgHeight = showLyrics ? LYRICS_TOP + visibleVerses * LYRIC_ROW_H + 10 : STAFF_TOP + 76;
  const { top: meterTop, bottom: meterBottom } = meterParts(score.meter);
  const rowStartKey = effectiveKeyAtMeasure(score, rowIndices[0]);
  const rowStartFifths = rowStartKey.fifths;
  const rowKeyAccCount = Math.abs(rowStartFifths);

  const clefWidth = 30;
  const keyWidth = rowKeyAccCount > 0 ? rowKeyAccCount * 9 + 6 : 0;
  const isFirstRow = rowIndices[0] === 0;
  const meterWidth = isFirstRow ? 22 : 0;
  const prefixWidth = clefWidth + keyWidth + meterWidth + 14;

  const remainingWidth = SVG_WIDTH - 20 - prefixWidth;
  const rowBarMetrics = rowIndices.map((mIdx, col) =>
    computeMeasureMetrics(score, mIdx, {
      showClef: false,
      showKeySignature: col > 0 && Boolean(score.measures[mIdx]?.keyChange),
      showMeter: false,
      showChords,
      showLyrics,
      stepPx: STEP,
      lyricFontSize: 11.5,
      chordFontSize: 12.5,
      isLastInScore: mIdx === score.measures.length - 1,
    }),
  );
  const sumBarMin = rowBarMetrics.reduce((s, m) => s + m.minWidth, 0) || 1;
  const barWidths = rowBarMetrics.map(m => (remainingWidth * m.minWidth) / sumBarMin);
  const allHairpins = computeHairpinSpans(score.measures);

  const elements: string[] = [];

  // 5 continuous staff lines across the entire system
  for (let line = 0; line < 5; line++) {
    const ly = STAFF_TOP + line * (2 * STEP);
    elements.push(`<line x1="10" y1="${ly}" x2="${SVG_WIDTH - 10}" y2="${ly}" stroke="#4e635d" stroke-width="1"/>`);
  }

  // Left opening barline
  elements.push(`<line x1="10" y1="${STAFF_TOP}" x2="10" y2="${STAFF_TOP + 8 * STEP}" stroke="#172f2b" stroke-width="1.3"/>`);

  // Treble clef
  elements.push(renderTrebleClefSvg(14));

  // Key signature at start of system
  const keyStartX = 14 + clefWidth + 2;
  for (let i = 0; i < rowKeyAccCount; i++) {
    const step = rowStartFifths > 0 ? SHARP_TREBLE_STEPS[i] : FLAT_TREBLE_STEPS[i];
    elements.push(renderAccidentalSvg(keyStartX + i * 9, pitchY(step), rowStartFifths > 0 ? 1 : -1));
  }

  // Time signature on first system only
  if (isFirstRow) {
    const meterX = keyStartX + keyWidth + 8;
    elements.push(
      `<text x="${meterX}" y="${STAFF_TOP + 18}" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="20" fill="#172f2b">${meterTop}</text>`,
    );
    elements.push(
      `<text x="${meterX}" y="${STAFF_TOP + 40}" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="20" fill="#172f2b">${meterBottom}</text>`,
    );
  }

  // Verse index labels on left edge
  if (showLyrics && visibleVerses > 1) {
    for (let v = 0; v < visibleVerses; v++) {
      elements.push(
        `<text x="12" y="${LYRICS_TOP + v * LYRIC_ROW_H + 12}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="600" font-size="11" fill="#50655d">${v + 1}.</text>`,
      );
    }
  }

  let cursorX = 10 + prefixWidth;

  for (let col = 0; col < rowIndices.length; col++) {
    const mIdx = rowIndices[col];
    const measure = score.measures[mIdx];
    const nextMeasure = score.measures[mIdx + 1];
    const mMetrics = rowBarMetrics[col];
    const barW = barWidths[col];
    const effectiveKey = effectiveKeyAtMeasure(score, mIdx);
    const barLeftEdge = col === 0 ? 10 + prefixWidth : cursorX;
    const barEndX = barLeftEdge + barW;
    const isLastInScore = mIdx === score.measures.length - 1;
    const isPickup = Boolean(score.pickup && mIdx === 0);
    const displayNum = score.pickup ? mIdx : mIdx + 1;

    let barContentStartX = col === 0 ? barLeftEdge : barLeftEdge + 8;

    // Left repeat barline (|:)
    if (measure.barlineStart === 'repeat-start') {
      const rx = col === 0 ? barLeftEdge - 6 : barLeftEdge + 2;
      elements.push(`<line x1="${rx}" y1="${STAFF_TOP}" x2="${rx}" y2="${STAFF_TOP + 8 * STEP}" stroke="#172f2b" stroke-width="3.0"/>`);
      elements.push(`<line x1="${rx + 4.5}" y1="${STAFF_TOP}" x2="${rx + 4.5}" y2="${STAFF_TOP + 8 * STEP}" stroke="#172f2b" stroke-width="1.1"/>`);
      elements.push(`<circle cx="${rx + 9}" cy="${STAFF_TOP + 3 * STEP}" r="1.8" fill="#172f2b"/>`);
      elements.push(`<circle cx="${rx + 9}" cy="${STAFF_TOP + 5 * STEP}" r="1.8" fill="#172f2b"/>`);
      barContentStartX = Math.max(barContentStartX, rx + 16);
    }

    // Mid-song key signature change inside row (not column 0 which already shows rowStartKey)
    if (col > 0 && measure.keyChange) {
      const kcFifths = measure.keyChange.fifths;
      const kcCount = Math.abs(kcFifths);
      for (let k = 0; k < kcCount; k++) {
        const step = kcFifths > 0 ? SHARP_TREBLE_STEPS[k] : FLAT_TREBLE_STEPS[k];
        elements.push(
          renderAccidentalSvg(barContentStartX + k * 7.5, pitchY(step), kcFifths > 0 ? 1 : -1),
        );
      }
      if (kcCount > 0) {
        barContentStartX += kcCount * 7.5 + 8;
      }
    }

    // Measure number, section badge, key-change label, expression
    const numX = col === 0 ? 12 : barLeftEdge + 4;
    elements.push(
      `<text x="${numX}" y="13" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="600" font-size="9.5" fill="#657973">${isPickup ? 'Lấy đà' : displayNum}</text>`,
    );
    let badgeCursorX = numX + (isPickup ? 36 : 16);
    if (measure.section?.trim()) {
      const secText = esc(measure.section.trim());
      const badgeW = Math.min(90, measure.section.trim().length * 6.5 + 12);
      elements.push(`<rect x="${badgeCursorX}" y="2" width="${badgeW}" height="14" rx="4" fill="#f9d694"/>`);
      elements.push(
        `<text x="${badgeCursorX + 6}" y="12" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="9.5" fill="#172f2b">${secText}</text>`,
      );
      badgeCursorX += badgeW + 5;
    }
    if (measure.keyChange && mIdx > 0) {
      const kcLabel = `→ ${esc(shortKeyLabel(measure.keyChange))}`;
      elements.push(
        `<text x="${badgeCursorX}" y="12" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="9.5" fill="#146753">${kcLabel}</text>`,
      );
      badgeCursorX += 34;
    }
    if (measure.expression?.trim()) {
      elements.push(
        `<text x="${badgeCursorX}" y="12" font-family="Georgia, serif" font-style="italic" font-size="10" fill="#172f2b">${esc(measure.expression.trim())}</text>`,
      );
    }

    // Navigation mark
    if (measure.navigation) {
      const nav = renderNavLabel(measure.navigation);
      const navX = nav.alignLeft ? barLeftEdge + 22 : barEndX - 4;
      const anchor = nav.alignLeft ? 'start' : 'end';
      elements.push(
        `<text x="${navX}" y="13" text-anchor="${anchor}" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="10.5" fill="#172f2b">${esc(nav.text)}</text>`,
      );
    }

    // Volta bracket (1. / 2. / 1,2.)
    if (measure.ending) {
      const vx1 = barLeftEdge + 2;
      const vx2 = barEndX - 2;
      const vy = 18;
      elements.push(`<line x1="${vx1}" y1="${vy + 9}" x2="${vx1}" y2="${vy}" stroke="#172f2b" stroke-width="1.2"/>`);
      elements.push(`<line x1="${vx1}" y1="${vy}" x2="${vx2}" y2="${vy}" stroke="#172f2b" stroke-width="1.2"/>`);
      if (measure.ending === '1') {
        elements.push(`<line x1="${vx2}" y1="${vy}" x2="${vx2}" y2="${vy + 9}" stroke="#172f2b" stroke-width="1.2"/>`);
      }
      elements.push(
        `<text x="${vx1 + 4}" y="${vy + 10}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="9.5" fill="#172f2b">${esc(measure.ending)}.</text>`,
      );
    }

    const effectiveBarEnd: BarlineEnd =
      measure.barlineEnd ??
      (nextMeasure?.keyChange ? 'double' : isLastInScore ? 'final' : 'single');

    const carriedTie = getCarriedTiePitch(score.measures, mIdx);
    const displayedAccs = computeDisplayedAccidentals(measure.entries, effectiveKey.fifths, carriedTie);

    // Elastic lyrics-aware note X positions inside [barLeftEdge, barEndX]
    const localXs = layoutPositionsForWidth(mMetrics, barW);
    const xs = localXs.map(lx => barLeftEdge + lx);

    // Auto-beaming & Tuplet brackets
    const beamGroups = computeBeamGroups(measure.entries, score.meter);
    const tupletBrackets = computeTupletBrackets(measure.entries, beamGroups);
    const beamedIndices = new Set<number>();
    const beamedStemMap = new Map<number, { stemUp: boolean; stemX: number; noteY: number; beamY: number }>();

    for (const group of beamGroups) {
      const firstIdx = group.indices[0];
      const lastIdx = group.indices[group.indices.length - 1];
      const firstX = xs[firstIdx];
      const lastX = xs[lastIdx];
      const dx = Math.max(1, lastX - firstX);
      const firstY = pitchY(measure.entries[firstIdx].pitch!.step);
      const lastY = pitchY(measure.entries[lastIdx].pitch!.step);
      const clampedDiff = Math.max(-9, Math.min(9, (lastY - firstY) * 0.55));
      const slope = clampedDiff / dx;
      const stemH = 26;
      const minStem = 21;
      let startBeamY = group.stemUp ? firstY - stemH : firstY + stemH;

      for (const idx of group.indices) {
        const ny = pitchY(measure.entries[idx].pitch!.step);
        const ty = startBeamY + slope * (xs[idx] - firstX);
        if (group.stemUp && ty > ny - minStem) startBeamY -= ty - (ny - minStem);
        if (!group.stemUp && ty < ny + minStem) startBeamY += ny + minStem - ty;
      }

      for (const idx of group.indices) {
        beamedIndices.add(idx);
        const sx = group.stemUp ? xs[idx] + 5.0 : xs[idx] - 5.0;
        const ny = pitchY(measure.entries[idx].pitch!.step);
        const by = startBeamY + slope * (xs[idx] - firstX);
        beamedStemMap.set(idx, { stemUp: group.stemUp, stemX: sx, noteY: ny, beamY: by });
        elements.push(`<line x1="${sx}" y1="${ny}" x2="${sx}" y2="${by}" stroke="#172f2b" stroke-width="1.35"/>`);
      }

      const firstInfo = beamedStemMap.get(firstIdx)!;
      const lastInfo = beamedStemMap.get(lastIdx)!;
      const beamOffset = group.stemUp ? 5 : -5;
      elements.push(
        `<line x1="${firstInfo.stemX - 0.5}" y1="${firstInfo.beamY}" x2="${lastInfo.stemX + 0.5}" y2="${lastInfo.beamY}" stroke="#172f2b" stroke-width="3.2"/>`,
      );
      for (const seg of group.secondarySegments) {
        const fInfo = beamedStemMap.get(seg.from)!;
        const tInfo = beamedStemMap.get(seg.to)!;
        if (seg.stub) {
          const stubLen = 7.5;
          const x1 = seg.stub === 'left' ? fInfo.stemX - stubLen : fInfo.stemX;
          const x2 = seg.stub === 'left' ? fInfo.stemX : fInfo.stemX + stubLen;
          const y1 = fInfo.beamY + slope * (x1 - fInfo.stemX) + beamOffset;
          const y2 = fInfo.beamY + slope * (x2 - fInfo.stemX) + beamOffset;
          elements.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#172f2b" stroke-width="2.6"/>`);
        } else {
          elements.push(
            `<line x1="${fInfo.stemX}" y1="${fInfo.beamY + beamOffset}" x2="${tInfo.stemX}" y2="${tInfo.beamY + beamOffset}" stroke="#172f2b" stroke-width="2.6"/>`,
          );
        }
      }
    }

    // Triplet brackets & '3'
    for (const tb of tupletBrackets) {
      const fIdx = tb.indices[0];
      const lIdx = tb.indices[tb.indices.length - 1];
      const x1 = xs[fIdx] - 4;
      const x2 = xs[lIdx] + 4;
      const midX = (x1 + x2) / 2;
      if (tb.isBeamed) {
        const fInfo = beamedStemMap.get(fIdx);
        const lInfo = beamedStemMap.get(lIdx);
        const midY = fInfo && lInfo ? (fInfo.beamY + lInfo.beamY) / 2 : STAFF_TOP - 8;
        const textY = tb.stemUp ? midY - 4 : midY + 12;
        elements.push(
          `<text x="${midX}" y="${textY}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="10.5" fill="#172f2b">3</text>`,
        );
      } else {
        let minY = STAFF_TOP - 8;
        for (const idx of tb.indices) {
          const p = measure.entries[idx].pitch;
          if (p) {
            const ny = pitchY(p.step) - (p.step < 6 ? 32 : 12);
            if (ny < minY) minY = ny;
          }
        }
        const by = Math.max(38, minY);
        elements.push(`<line x1="${x1}" y1="${by + 4}" x2="${x1}" y2="${by}" stroke="#172f2b" stroke-width="1"/>`);
        elements.push(`<line x1="${x1}" y1="${by}" x2="${Math.max(x1, midX - 6)}" y2="${by}" stroke="#172f2b" stroke-width="1"/>`);
        elements.push(`<line x1="${Math.min(x2, midX + 6)}" y1="${by}" x2="${x2}" y2="${by}" stroke="#172f2b" stroke-width="1"/>`);
        elements.push(`<line x1="${x2}" y1="${by}" x2="${x2}" y2="${by + 4}" stroke="#172f2b" stroke-width="1"/>`);
        elements.push(
          `<text x="${midX}" y="${by + 3.5}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="10.5" fill="#172f2b">3</text>`,
        );
      }
    }

    // Incoming cross-bar tie half-arc (smooth proportional arch)
    if (carriedTie && measure.entries[0]?.pitch && xs[0] !== undefined) {
      const y = pitchY(measure.entries[0].pitch.step);
      const below = measure.entries[0].pitch.step < 6;
      const ty = below ? y + 6 : y - 6;
      const tx2 = xs[0] - 5;
      const tx1 = Math.max(barLeftEdge + 1, tx2 - Math.min(18, Math.max(8, tx2 - barLeftEdge - 1)));
      const span = tx2 - tx1;
      if (span >= 4) {
        const arch = Math.min(6.5, Math.max(2.2, span * 0.25));
        const ctrlY = below ? ty + arch : ty - arch;
        elements.push(
          `<path d="M${tx1} ${ty} Q${(tx1 + tx2) / 2} ${ctrlY} ${tx2} ${ty}" fill="none" stroke="#172f2b" stroke-width="1.5" stroke-linecap="round"/>`,
        );
      }
    }

    // Slur segments
    const slurSegments = getMeasureSlurSegments(score.measures, mIdx);
    for (const seg of slurSegments) {
      const x1 = seg.startEntry !== null && xs[seg.startEntry] !== undefined ? xs[seg.startEntry] + 2 : barLeftEdge + 2;
      const x2 = seg.endEntry !== null && xs[seg.endEntry] !== undefined ? xs[seg.endEntry] - 2 : barEndX - 2;
      if (x2 <= x1 + 6) continue;
      const sEntry = seg.startEntry !== null ? measure.entries[seg.startEntry] : measure.entries[0];
      const eEntry = seg.endEntry !== null ? measure.entries[seg.endEntry] : measure.entries[measure.entries.length - 1];
      const y1b = sEntry?.pitch ? pitchY(sEntry.pitch.step) : STAFF_TOP + 22;
      const y2b = eEntry?.pitch ? pitchY(eEntry.pitch.step) : STAFF_TOP + 22;
      const y1 = seg.above ? Math.min(y1b - 11, STAFF_TOP - 2) : Math.max(y1b + 11, STAFF_TOP + 48);
      const y2 = seg.above ? Math.min(y2b - 11, STAFF_TOP - 2) : Math.max(y2b + 11, STAFF_TOP + 48);
      const arch = Math.min(14, Math.max(8, (x2 - x1) * 0.14));
      const midY = (y1 + y2) / 2 + (seg.above ? -arch : arch);
      elements.push(
        `<path d="M${x1} ${y1} Q${(x1 + x2) / 2} ${midY} ${x2} ${y2}" fill="none" stroke="#172f2b" stroke-width="1.6" stroke-linecap="round"/>`,
      );
    }

    // Hairpins (continuous across barlines)
    for (const span of allHairpins) {
      if (mIdx < span.startMeasure || mIdx > span.endMeasure) continue;
      const isStart = mIdx === span.startMeasure;
      const isEnd = mIdx === span.endMeasure;
      const x1 = isStart && xs[span.startEntry] !== undefined ? xs[span.startEntry] - 4 : barLeftEdge + 2;
      const x2 = isEnd && xs[span.endEntry] !== undefined ? xs[span.endEntry] + 8 : barEndX - 2;
      if (x2 <= x1 + 8) continue;
      const cy = STAFF_TOP + 64;
      const fullSpread = 4.8;
      const midSpread = 2.4;
      const leftSpread = span.kind === 'cresc' ? (isStart ? 0 : midSpread) : (isStart ? fullSpread : midSpread);
      const rightSpread = span.kind === 'cresc' ? (isEnd ? fullSpread : midSpread) : (isEnd ? 0 : midSpread);
      elements.push(`<line x1="${x1}" y1="${cy - leftSpread}" x2="${x2}" y2="${cy - rightSpread}" stroke="#172f2b" stroke-width="1.2"/>`);
      elements.push(`<line x1="${x1}" y1="${cy + leftSpread}" x2="${x2}" y2="${cy + rightSpread}" stroke="#172f2b" stroke-width="1.2"/>`);
    }

    // Notes, symbols, ties, dynamics, chords, lyrics, melisma extenders
    for (let i = 0; i < measure.entries.length; i++) {
      const entry = measure.entries[i];
      const x = xs[i];
      const nextX = i + 1 < xs.length ? xs[i + 1] : barEndX - 2;
      const y = entry.pitch ? pitchY(entry.pitch.step) : STAFF_TOP + 22;
      const beamed = beamedIndices.has(i);
      const stemInfo = beamedStemMap.get(i);
      const stemUp = stemInfo ? stemInfo.stemUp : entry.pitch !== null && entry.pitch.step < 6;

      if (showChords && entry.chord) {
        elements.push(
          `<text x="${x}" y="35" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="12.5" fill="#146753">${esc(entry.chord)}</text>`,
        );
      }

      elements.push(renderNoteSvg(x, entry, displayedAccs[i], beamed));

      if (entry.fermata) {
        elements.push(renderFermataSvg(x, Math.min(y - 18, STAFF_TOP - 9)));
      }
      if (entry.ornament) {
        elements.push(renderOrnamentSvg(x, Math.min(y - 16, STAFF_TOP - 8) - (entry.fermata ? 11 : 0), entry.ornament));
      }
      if (entry.articulation && entry.pitch) {
        const artY = stemUp ? y + 11 : y - 11;
        elements.push(renderArticulationSvg(x, artY, entry.articulation));
      }
      if (entry.breathAfter) {
        elements.push(renderBreathSvg(x + 10, entry.breathAfter));
      }
      if (entry.dynamic) {
        elements.push(
          `<text x="${x}" y="${STAFF_TOP + 68}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="12" fill="#172f2b">${esc(entry.dynamic)}</text>`,
        );
      }

      // Tie arc (intra-bar & cross-bar with smooth proportional arch)
      const isLastEntry = i === measure.entries.length - 1;
      const connectsIntra = !isLastEntry && samePitch(entry.pitch, measure.entries[i + 1]?.pitch);
      const connectsCross = isLastEntry && Boolean(nextMeasure?.entries[0]?.pitch && samePitch(entry.pitch, nextMeasure.entries[0].pitch));
      if (entry.tieToNext && entry.pitch && (connectsIntra || connectsCross || isLastEntry)) {
        const ty = stemUp ? y + 6 : y - 6;
        const tx1 = x + 5;
        const tx2 = connectsIntra ? Math.max(tx1 + 6, nextX - 5) : barEndX - 1;
        const span = tx2 - tx1;
        if (span >= 4) {
          const arch = Math.min(8.5, Math.max(2.2, span * 0.24));
          const ctrlY = stemUp ? ty + arch : ty - arch;
          elements.push(
            `<path d="M${tx1} ${ty} Q${(tx1 + tx2) / 2} ${ctrlY} ${tx2} ${ty}" fill="none" stroke="#172f2b" stroke-width="1.5" stroke-linecap="round"/>`,
          );
        }
      }

      // Lyrics + melisma extender lines
      if (showLyrics && entry.pitch && entry.lyrics && entry.lyrics.length > 0) {
        const melisma = getMelismaEndIndexInMeasure(score.measures, mIdx, i);
        for (let v = 0; v < visibleVerses; v++) {
          const syl = entry.lyrics[v]?.trim();
          if (!syl) continue;
          const ly = LYRICS_TOP + v * LYRIC_ROW_H + 12;
          elements.push(
            `<text x="${x}" y="${ly}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="11.5" fill="#172f2b">${esc(syl)}</text>`,
          );
          if (!syl.endsWith('-') && (melisma.endEntryInMeasure !== null || melisma.continuesPastBar)) {
            const extStart = x + Math.max(10, syl.length * 3.4);
            const extEnd = melisma.continuesPastBar
              ? barEndX - 3
              : melisma.endEntryInMeasure !== null && xs[melisma.endEntryInMeasure] !== undefined
                ? xs[melisma.endEntryInMeasure] + 6
                : extStart;
            if (extEnd > extStart + 4) {
              elements.push(
                `<line x1="${extStart}" y1="${ly + 1}" x2="${extEnd}" y2="${ly + 1}" stroke="#172f2b" stroke-width="0.95"/>`,
              );
            }
          }
        }
      }
    }

    // Right barline
    elements.push(renderRightBarlineSvg(barEndX, effectiveBarEnd));

    cursorX = barEndX;
  }

  return `<svg class="system-svg" viewBox="0 0 ${SVG_WIDTH} ${svgHeight}" width="100%" xmlns="http://www.w3.org/2000/svg">${elements.join('')}</svg>`;
}

/**
 * Generates a self-contained, A4 print-ready HTML document with crisp inline SVG vector music notation
 * (including beams, triplets, slurs, ties, mid-song key changes, repeat barlines, voltas, dynamics,
 * articulations, navigation marks, melisma lyric extenders, and a subtle brand logo footer mark).
 */
export function buildPrintableSheetHtml(score: Score, options: PrintOptions = {}): string {
  const measuresPerRow = options.measuresPerRow ?? 4;
  const showChords = options.showChords ?? true;
  const showLyrics = options.showLyrics ?? true;

  const rows: number[][] = [];
  for (let i = 0; i < score.measures.length; i += measuresPerRow) {
    const row: number[] = [];
    for (let j = i; j < Math.min(score.measures.length, i + measuresPerRow); j++) {
      row.push(j);
    }
    rows.push(row);
  }

  const title = esc(score.title.trim() || 'Bản nhạc mới');
  const composer = score.composer?.trim() ? esc(score.composer.trim()) : '';
  const tempo = score.tempo?.trim() ? esc(score.tempo.trim()) : '';
  const metaLeft = `${esc(keyLabel(score.key))} · Nhịp ${esc(score.meter)}${tempo ? ` · ${tempo}` : ''}`;

  const systemsHtml = rows
    .map(row => `<div class="system">${renderSystemRowSvg(score, row, showChords, showLyrics)}</div>`)
    .join('\n');

  const footerLogoSvg = `<svg width="18" height="18" viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;"><path d="${BRAND_LOGO_PATH}" fill="none" stroke="#146753" stroke-width="7.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
<style>
  @page {
    size: A4 portrait;
    margin: 15mm 13mm;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #172f2b;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }
  .sheet-page {
    width: 100%;
    max-width: 780px;
    margin: 0 auto;
    padding: 8px 4px;
  }
  .header {
    text-align: center;
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid #dce4da;
  }
  .title {
    margin: 0 0 8px 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 26px;
    font-weight: 700;
    color: #172f2b;
    letter-spacing: -0.4px;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    font-size: 12px;
    color: #50655d;
  }
  .composer {
    font-style: italic;
    font-weight: 600;
    color: #172f2b;
  }
  .system {
    margin-bottom: 12px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .system-svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .footer {
    margin-top: 18px;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    color: #7c8f88;
    border-top: 1px solid #eef2ed;
    padding-top: 8px;
  }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet-page { padding: 0; }
  }
</style>
</head>
<body>
  <div class="sheet-page">
    <div class="header">
      <h1 class="title">${title}</h1>
      <div class="meta-row">
        <span>${metaLeft}</span>
        ${composer ? `<span class="composer">${composer}</span>` : '<span></span>'}
      </div>
    </div>
    ${systemsHtml}
    <div class="footer">${footerLogoSvg}<span>HymnSheet</span></div>
  </div>
</body>
</html>`;
}
