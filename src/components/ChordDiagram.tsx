import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { chordSymbolToMidiNotes } from '../music/playback';
import { playAccompanimentChord } from '../services/audioEngine';
import { AppIcon, hapticLight, radii, spacing, typeScale, useAppTheme } from '../ui';

/**
 * Common ergonomic open & barre Guitar chord shapes (6 strings E2 A2 D3 G3 B3 E4).
 * -1 = muted (x), 0 = open (o), >0 = fret number.
 */
const GUITAR_SHAPES: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0],
  Cm: [-1, 3, 5, 5, 4, 3],
  C7: [-1, 3, 2, 3, 1, 0],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  'C/E': [0, 3, 2, 0, 1, 0],
  D: [-1, -1, 0, 2, 3, 2],
  Dm: [-1, -1, 0, 2, 3, 1],
  Dm7: [-1, -1, 0, 2, 1, 1],
  D7: [-1, -1, 0, 2, 1, 2],
  'D7/F#': [2, 0, 0, 2, 1, 2],
  'D/F#': [2, 0, 0, 2, 3, 2],
  E: [0, 2, 2, 1, 0, 0],
  Em: [0, 2, 2, 0, 0, 0],
  Em7: [0, 2, 0, 0, 0, 0],
  E7: [0, 2, 0, 1, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  Fm: [1, 3, 3, 1, 1, 1],
  Fmaj7: [-1, -1, 3, 2, 1, 0],
  'F/G': [3, -1, 3, 2, 1, 1],
  'F#m': [2, 4, 4, 2, 2, 2],
  'F#m7': [2, 4, 2, 2, 2, 2],
  G: [3, 2, 0, 0, 0, 3],
  Gm: [3, 5, 5, 3, 3, 3],
  G7: [3, 2, 0, 0, 0, 1],
  Gsus4: [3, 3, 0, 0, 1, 3],
  'G/B': [-1, 2, 0, 0, 3, 3],
  A: [-1, 0, 2, 2, 2, 0],
  Am: [-1, 0, 2, 2, 1, 0],
  Am7: [-1, 0, 2, 0, 1, 0],
  Am9: [-1, 0, 2, 4, 1, 0],
  A7: [-1, 0, 2, 0, 2, 0],
  Bb: [-1, 1, 3, 3, 3, 1],
  B: [-1, 2, 4, 4, 4, 2],
  Bm: [-1, 2, 4, 4, 3, 2],
  Bm7: [-1, 2, 4, 2, 3, 2],
  B7: [-1, 2, 1, 2, 0, 2],
};

const OPEN_STRING_PCS = [4, 9, 2, 7, 11, 4]; // E A D G B E

/**
 * Solves a playable 6-string guitar fingering for any chord symbol,
 * falling back to algorithmic fret placement if not in the curated lookup table.
 */
function resolveGuitarFrets(symbol: string, midis: number[]): number[] {
  const clean = symbol.trim();
  if (GUITAR_SHAPES[clean]) return GUITAR_SHAPES[clean];
  // Try stripping slash bass for fallback
  const baseOnly = clean.split('/')[0];
  if (GUITAR_SHAPES[baseOnly]) return GUITAR_SHAPES[baseOnly];

  const pcs = new Set(midis.map(m => ((m % 12) + 12) % 12));
  if (pcs.size === 0) return [-1, -1, -1, -1, -1, -1];
  const bassPc = ((midis[0] % 12) + 12) % 12;

  // Find lowest playable fret in 0..4 for each string that belongs to the chord
  const frets = OPEN_STRING_PCS.map(openPc => {
    for (let f = 0; f <= 4; f++) {
      if (pcs.has((openPc + f) % 12)) return f;
    }
    return -1;
  });
  // Ensure lowest sounding string matches bassPc if possible
  for (let s = 0; s < 3; s++) {
    const f = frets[s];
    if (f >= 0 && (OPEN_STRING_PCS[s] + f) % 12 === bassPc) break;
    if (f >= 0) frets[s] = -1;
  }
  return frets;
}

function GuitarDiagramSvg({
  frets,
  ink,
  muted,
  accent,
  bg,
}: {
  frets: number[];
  ink: string;
  muted: string;
  accent: string;
  bg: string;
}) {
  const activeFrets = frets.filter(f => f > 0);
  const minFret = activeFrets.length > 0 ? Math.min(...activeFrets) : 1;
  const maxFret = activeFrets.length > 0 ? Math.max(...activeFrets) : 4;
  const baseFret = maxFret <= 4 ? 1 : minFret;

  const w = 112;
  const h = 104;
  const left = 22;
  const top = 22;
  const stringGap = 14;
  const fretGap = 17;

  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {/* Base fret number if shifted */}
      {baseFret > 1 ? (
        <SvgText x={4} y={top + 13} fill={muted} fontSize={10} fontWeight="600">
          {baseFret}fr
        </SvgText>
      ) : null}

      {/* Top nut or regular fret line */}
      <Line
        x1={left}
        y1={top}
        x2={left + 5 * stringGap}
        y2={top}
        stroke={ink}
        strokeWidth={baseFret === 1 ? 3 : 1}
      />

      {/* Horizontal frets */}
      {[1, 2, 3, 4].map(f => (
        <Line
          key={`f-${f}`}
          x1={left}
          y1={top + f * fretGap}
          x2={left + 5 * stringGap}
          y2={top + f * fretGap}
          stroke={muted}
          strokeOpacity={0.55}
          strokeWidth={1}
        />
      ))}

      {/* Vertical strings */}
      {[0, 1, 2, 3, 4, 5].map(s => (
        <Line
          key={`s-${s}`}
          x1={left + s * stringGap}
          y1={top}
          x2={left + s * stringGap}
          y2={top + 4 * fretGap}
          stroke={muted}
          strokeOpacity={0.65}
          strokeWidth={1}
        />
      ))}

      {/* Finger dots, open (o), muted (×) */}
      {frets.map((fret, s) => {
        const x = left + s * stringGap;
        if (fret < 0) {
          return (
            <SvgText
              key={`m-${s}`}
              x={x}
              y={top - 7}
              fill={muted}
              fontSize={10}
              textAnchor="middle"
            >
              ×
            </SvgText>
          );
        }
        if (fret === 0) {
          return (
            <Circle
              key={`o-${s}`}
              cx={x}
              cy={top - 10}
              r={3.5}
              fill="none"
              stroke={ink}
              strokeWidth={1.3}
            />
          );
        }
        const rel = fret - baseFret + 1;
        if (rel < 1 || rel > 4) return null;
        return (
          <Circle
            key={`d-${s}`}
            cx={x}
            cy={top + (rel - 0.5) * fretGap}
            r={5.2}
            fill={accent}
            stroke={bg}
            strokeWidth={1}
          />
        );
      })}
    </Svg>
  );
}

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11]; // C D E F G A B
const BLACK_OFFSETS: { pc: number; afterWhiteIdx: number }[] = [
  { pc: 1, afterWhiteIdx: 0 },
  { pc: 3, afterWhiteIdx: 1 },
  { pc: 6, afterWhiteIdx: 3 },
  { pc: 8, afterWhiteIdx: 4 },
  { pc: 10, afterWhiteIdx: 5 },
];

function PianoChordSvg({
  midis,
  accent,
  isDark,
}: {
  midis: number[];
  accent: string;
  isDark: boolean;
}) {
  // Highlight pitch classes cleanly across 1.5 octaves (C..E)
  const pcs = new Set(midis.map(m => ((m % 12) + 12) % 12));
  const bassPc = midis.length > 0 ? ((midis[0] % 12) + 12) % 12 : -1;

  const whiteCount = 10; // C D E F G A B C D E
  const keyW = 16;
  const keyH = 62;
  const w = whiteCount * keyW + 2;
  const h = keyH + 4;
  const whiteFill = isDark ? '#E5E5EA' : '#FFFFFF';
  const strokeCol = isDark ? '#3A3A3C' : '#C7C7CC';
  const blackFill = '#1C1C1E';

  const whiteKeys = Array.from({ length: whiteCount }, (_, idx) => WHITE_PCS[idx % 7]);
  const blackKeys: { pc: number; x: number }[] = [];
  for (let oct = 0; oct < 2; oct++) {
    for (const bk of BLACK_OFFSETS) {
      const idx = oct * 7 + bk.afterWhiteIdx;
      if (idx + 1 >= whiteCount) continue;
      blackKeys.push({ pc: bk.pc, x: 1 + (idx + 1) * keyW - 5.5 });
    }
  }

  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {whiteKeys.map((pc, idx) => {
        const active = pcs.has(pc);
        const isBass = pc === bassPc;
        return (
          <React.Fragment key={`w-${idx}`}>
            <Rect
              x={1 + idx * keyW}
              y={1}
              width={keyW - 1}
              height={keyH}
              rx={2.5}
              fill={active ? accent : whiteFill}
              fillOpacity={active ? (isBass ? 0.95 : 0.72) : 1}
              stroke={strokeCol}
              strokeWidth={1}
            />
          </React.Fragment>
        );
      })}
      {blackKeys.map((bk, idx) => {
        const active = pcs.has(bk.pc);
        return (
          <Rect
            key={`b-${idx}`}
            x={bk.x}
            y={1}
            width={11}
            height={38}
            rx={2}
            fill={active ? accent : blackFill}
            stroke={active ? '#FFFFFF' : '#000000'}
            strokeWidth={active ? 1.2 : 0.6}
          />
        );
      })}
    </Svg>
  );
}

/**
 * Interactive Visual Guitar + Piano Chord Diagram card with 1-tap audio preview.
 */
export function ChordDiagram({ symbol }: { symbol: string }) {
  const { colors, isDark } = useAppTheme();
  const midis = chordSymbolToMidiNotes(symbol);
  if (midis.length === 0) return null;
  const frets = resolveGuitarFrets(symbol, midis);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceSecondary,
          borderColor: colors.separator,
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.symbol, { color: colors.tint }]}>{symbol}</Text>
        <Pressable
          onPress={() => {
            hapticLight();
            playAccompanimentChord(midis, 0.82, 'guitar', 1600, 22, 0);
          }}
          hitSlop={6}
          style={[styles.playPill, { backgroundColor: colors.tintSoft }]}
          accessibilityRole="button"
          accessibilityLabel={`Nghe thử hợp âm ${symbol}`}
        >
          <AppIcon name="volume" size={14} color={colors.tint} />
          <Text style={[styles.playText, { color: colors.tint }]}>Nghe thử</Text>
        </Pressable>
      </View>

      <View style={styles.diagramRow}>
        <View style={styles.diagramCol}>
          <Text style={[styles.caption, { color: colors.secondaryLabel }]}>Guitar</Text>
          <GuitarDiagramSvg
            frets={frets}
            ink={colors.label}
            muted={colors.secondaryLabel}
            accent={colors.tint}
            bg={colors.surfaceSecondary}
          />
        </View>
        <View style={styles.diagramCol}>
          <Text style={[styles.caption, { color: colors.secondaryLabel }]}>Piano</Text>
          <PianoChordSvg midis={midis} accent={colors.tint} isDark={isDark} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  symbol: {
    ...typeScale.title3,
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  playText: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
  diagramRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: spacing.md,
  },
  diagramCol: {
    alignItems: 'center',
    gap: 4,
  },
  caption: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
});
