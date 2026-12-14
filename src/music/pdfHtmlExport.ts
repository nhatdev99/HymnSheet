import {
  computeDisplayedAccidentals,
  entryTicks,
  FLAT_TREBLE_STEPS,
  getCarriedTiePitch,
  keyLabel,
  meterParts,
  meterTicks,
  samePitch,
  SHARP_TREBLE_STEPS,
} from './theory';
import type { Accidental, BaseDuration, Entry, Score } from './types';

export type PrintOptions = {
  measuresPerRow?: 3 | 4;
  showChords?: boolean;
  showLyrics?: boolean;
};

const SVG_WIDTH = 760;
const STAFF_TOP = 58;
const STEP = 5.5;
const LYRICS_TOP = 142;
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
  // Crisp vector treble clef centered on G4 line (STAFF_TOP + 33)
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
    // Sharp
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
    // Flat
    return `
      <g fill="none" stroke="#172f2b" stroke-linecap="round" stroke-linejoin="round">
        <line x1="${x - 2.5}" y1="${y - 12}" x2="${x - 2.5}" y2="${y + 4.5}" stroke-width="1.4"/>
        <path d="M${x - 2.5} ${y - 1.5} C${x + 2} ${y - 4.5} ${x + 5} ${y - 0.5} ${x + 3} ${y + 2.5} C${x + 1.5} ${y + 4.5} ${x - 1} ${y + 5} ${x - 2.5} ${y + 4.5}" stroke-width="1.6"/>
      </g>
    `;
  }
  // Natural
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

function renderNoteSvg(
  x: number,
  entry: Entry,
  displayedAcc: Accidental | null,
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
    parts.push(renderAccidentalSvg(x - 13, y, displayedAcc));
  }

  // Notehead
  const hollow = entry.duration >= 8;
  parts.push(
    `<ellipse cx="${x}" cy="${y}" rx="5.6" ry="4.1" transform="rotate(-18 ${x} ${y})" fill="${hollow ? '#ffffff' : '#172f2b'}" stroke="#172f2b" stroke-width="${hollow ? '1.8' : '0.8'}"/>`,
  );

  // Dot
  if (entry.dotted) {
    const onLine = Math.abs(step) % 2 === 0;
    const dotY = onLine ? y - STEP * 0.55 : y;
    parts.push(`<circle cx="${x + 9.5}" cy="${dotY}" r="2.1" fill="#172f2b"/>`);
  }

  // Stem & Flags
  if (entry.duration < 16) {
    const stemUp = step < 6;
    const stemX = stemUp ? x + 5.1 : x - 5.1;
    const stemY1 = stemUp ? y - 1 : y + 1;
    const stemY2 = stemUp ? y - 28 : y + 28;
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

function renderSystemRowSvg(
  score: Score,
  rowIndices: number[],
  showChords: boolean,
  showLyrics: boolean,
): string {
  const visibleVerses = showLyrics ? Math.max(1, Math.min(4, score.verseCount)) : 0;
  const svgHeight = showLyrics ? LYRICS_TOP + visibleVerses * LYRIC_ROW_H + 10 : STAFF_TOP + 68;
  const { top: meterTop, bottom: meterBottom } = meterParts(score.meter);
  const fifths = score.key.fifths;
  const keyAccCount = Math.abs(fifths);

  const clefWidth = 30;
  const keyWidth = keyAccCount > 0 ? keyAccCount * 9 + 6 : 0;
  const isFirstRow = rowIndices[0] === 0;
  const meterWidth = isFirstRow ? 22 : 0;
  const prefixWidth = clefWidth + keyWidth + meterWidth + 14;

  // Allocate widths proportionally so first bar compensates for clef + key + meter
  const remainingWidth = SVG_WIDTH - 20 - prefixWidth;
  const perBarBase = remainingWidth / rowIndices.length;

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

  // Key signature
  const keyStartX = 14 + clefWidth + 2;
  for (let i = 0; i < keyAccCount; i++) {
    const step = fifths > 0 ? SHARP_TREBLE_STEPS[i] : FLAT_TREBLE_STEPS[i];
    elements.push(renderAccidentalSvg(keyStartX + i * 9, pitchY(step), fifths > 0 ? 1 : -1));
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
  const totalCapacity = meterTicks(score.meter);

  for (let col = 0; col < rowIndices.length; col++) {
    const mIdx = rowIndices[col];
    const measure = score.measures[mIdx];
    const barStartX = col === 0 ? 10 + prefixWidth : cursorX + 12;
    const barEndX = 10 + prefixWidth + (col + 1) * perBarBase;
    const isLastInScore = mIdx === score.measures.length - 1;
    const isPickup = Boolean(score.pickup && mIdx === 0);
    const displayNum = score.pickup ? mIdx : mIdx + 1;

    // Measure number & optional section label
    const numX = col === 0 ? 12 : cursorX + 4;
    elements.push(
      `<text x="${numX}" y="14" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="600" font-size="10" fill="#657973">${isPickup ? 'Lấy đà' : displayNum}</text>`,
    );
    if (measure.section?.trim()) {
      const secText = esc(measure.section.trim());
      const badgeX = numX + (isPickup ? 38 : 18);
      const badgeW = Math.min(110, measure.section.trim().length * 7 + 14);
      elements.push(`<rect x="${badgeX}" y="3" width="${badgeW}" height="15" rx="4" fill="#f9d694"/>`);
      elements.push(
        `<text x="${badgeX + 7}" y="13.5" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="10" fill="#172f2b">${secText}</text>`,
      );
    }

    const noteArea = Math.max(20, barEndX - barStartX - (isLastInScore ? 16 : 10));
    const usedTicks = measure.entries.reduce((sum, e) => sum + entryTicks(e), 0);
    const denom = isPickup && usedTicks > 0 ? Math.max(usedTicks, 4) : totalCapacity;
    const carriedTie = getCarriedTiePitch(score.measures, mIdx);
    const displayedAccs = computeDisplayedAccidentals(measure.entries, fifths, carriedTie);

    const xs: number[] = [];
    let elapsed = 0;
    for (const entry of measure.entries) {
      xs.push(barStartX + (noteArea * elapsed) / denom);
      elapsed += entryTicks(entry);
    }

    for (let i = 0; i < measure.entries.length; i++) {
      const entry = measure.entries[i];
      const x = xs[i];
      const nextX = i + 1 < xs.length ? xs[i + 1] : barEndX - 4;

      if (showChords && entry.chord) {
        elements.push(
          `<text x="${x}" y="33" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700" font-size="13" fill="#146753">${esc(entry.chord)}</text>`,
        );
      }

      elements.push(renderNoteSvg(x, entry, displayedAccs[i]));

      // Tie arc
      if (
        entry.tieToNext &&
        entry.pitch &&
        (i + 1 === measure.entries.length || samePitch(entry.pitch, measure.entries[i + 1]?.pitch))
      ) {
        const y = pitchY(entry.pitch.step);
        const below = entry.pitch.step < 6;
        const ty = below ? y + 6 : y - 6;
        const ctrlY = below ? ty + 9 : ty - 9;
        const tx1 = x + 5;
        const tx2 = Math.max(tx1 + 10, nextX - 5);
        elements.push(
          `<path d="M${tx1} ${ty} Q${(tx1 + tx2) / 2} ${ctrlY} ${tx2} ${ty}" fill="none" stroke="#172f2b" stroke-width="1.5" stroke-linecap="round"/>`,
        );
      }

      // Lyrics
      if (showLyrics && entry.pitch && entry.lyrics && entry.lyrics.length > 0) {
        for (let v = 0; v < visibleVerses; v++) {
          const syl = entry.lyrics[v]?.trim();
          if (!syl) continue;
          elements.push(
            `<text x="${x}" y="${LYRICS_TOP + v * LYRIC_ROW_H + 12}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="11.5" fill="#172f2b">${esc(syl)}</text>`,
          );
        }
      }
    }

    // Right barline (double final barline on last measure)
    if (isLastInScore) {
      elements.push(
        `<line x1="${barEndX - 5}" y1="${STAFF_TOP}" x2="${barEndX - 5}" y2="${STAFF_TOP + 8 * STEP}" stroke="#172f2b" stroke-width="1.2"/>`,
      );
      elements.push(
        `<line x1="${barEndX}" y1="${STAFF_TOP}" x2="${barEndX}" y2="${STAFF_TOP + 8 * STEP}" stroke="#172f2b" stroke-width="3.2"/>`,
      );
    } else {
      elements.push(
        `<line x1="${barEndX}" y1="${STAFF_TOP}" x2="${barEndX}" y2="${STAFF_TOP + 8 * STEP}" stroke="#4e635d" stroke-width="1.1"/>`,
      );
    }

    cursorX = barEndX;
  }

  return `<svg class="system-svg" viewBox="0 0 ${SVG_WIDTH} ${svgHeight}" width="100%" xmlns="http://www.w3.org/2000/svg">${elements.join('')}</svg>`;
}

/**
 * Generates a self-contained, A4 print-ready HTML document with crisp inline SVG vector music notation.
 * Works offline on iOS/Android (expo-print) and Web (window.print) with zero external font dependencies.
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
    text-align: center;
    font-size: 10px;
    color: #7c8f88;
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
    <div class="footer">HymnSheet</div>
  </div>
</body>
</html>`;
}
