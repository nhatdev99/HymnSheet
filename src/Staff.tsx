import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  computeDisplayedAccidentals,
  defaultAlterForStep,
  durationName,
  DURATIONS,
  Entry,
  entryTicks,
  FLAT_TREBLE_STEPS,
  INPUT_HIGHEST_STEP,
  INPUT_LOWEST_STEP,
  KeySignature,
  Meter,
  meterParts,
  meterTicks,
  Pitch,
  pitchLabel,
  samePitch,
  SHARP_TREBLE_STEPS,
} from './score';
import { musicFontAscentRatio, MusicFontId } from './services/displaySettings';
import { fonts, palette } from './theme';

const STAFF_TOP = 58;
const STEP = 6;
const LYRICS_TOP = 144;
const LYRIC_ROW_HEIGHT = 22;

const pitchY = (step: number) => STAFF_TOP + (10 - step) * STEP;

function accidentalGlyph(alter: -1 | 0 | 1): string {
  if (alter === 1) return '\uE262';
  if (alter === -1) return '\uE260';
  return '\uE261';
}

function noteheadGlyph(duration: Entry['duration']): string {
  if (duration === 16) return '\uE0A2';
  if (duration === 8) return '\uE0A3';
  return '\uE0A4';
}

function flagGlyph(duration: Entry['duration'], stemUp: boolean): string | null {
  if (duration === 2) return stemUp ? '\uE240' : '\uE241';
  if (duration === 1) return stemUp ? '\uE242' : '\uE243';
  return null;
}

function timeSigGlyph(num: number): string {
  return String(num)
    .split('')
    .map(ch => String.fromCharCode(0xe080 + Number(ch)))
    .join('');
}

function ledgerStepsFor(step: number): number[] {
  const lines: number[] = [];
  if (step <= 0) {
    for (let s = 0; s >= step; s -= 2) lines.push(s);
  } else if (step >= 12) {
    for (let s = 12; s <= step; s += 2) lines.push(s);
  }
  return lines;
}

/**
 * Computes exact unclipped vertical text box positioning for any SMuFL font
 * (Bravura, Leland, Petaluma) so its musical baseline sits precisely at `baselineY`.
 */
function smuflBox(font: MusicFontId, fontSize: number, baselineY: number) {
  const half = Math.ceil(fontSize * musicFontAscentRatio(font)) + 1;
  return {
    fontFamily: font,
    fontSize,
    lineHeight: half * 2,
    top: baselineY - half,
    includeFontPadding: false as const,
  };
}

export type StaffProps = {
  entries: Entry[];
  meter: Meter;
  keySignature: KeySignature;
  verseCount: number;
  selectedEntry: number | null;
  activeVerse?: number;
  musicFont?: MusicFontId;
  showChords?: boolean;
  showLyrics?: boolean;
  showClef?: boolean;
  showKeySignature?: boolean;
  showMeter?: boolean;
  showVerseNumbers?: boolean;
  isLastMeasure?: boolean;
  isPickup?: boolean;
  sectionLabel?: string;
  measureNumber?: number;
  carriedTiePitch?: Pitch | null;
  compact?: boolean;
  dense?: boolean;
  onAdd?: (pitch: Pitch) => void;
  onSelect?: (index: number) => void;
  onSelectChord?: (index: number) => void;
  onPressMeasure?: () => void;
};

export function Staff({
  entries,
  meter,
  keySignature,
  verseCount,
  selectedEntry,
  activeVerse,
  musicFont = 'Bravura',
  showChords = true,
  showLyrics = true,
  showClef = true,
  showKeySignature = true,
  showMeter = true,
  showVerseNumbers = true,
  isLastMeasure = false,
  isPickup = false,
  sectionLabel,
  measureNumber,
  carriedTiePitch = null,
  compact = false,
  dense = false,
  onAdd,
  onSelect,
  onSelectChord,
  onPressMeasure,
}: StaffProps) {
  const [width, setWidth] = useState(0);
  const pressY = useRef<number | undefined>(undefined);

  const visibleVerses = showLyrics ? Math.max(1, Math.min(4, verseCount)) : 0;
  const totalHeight = showLyrics
    ? LYRICS_TOP + visibleVerses * LYRIC_ROW_HEIGHT + 8
    : STAFF_TOP + 76;

  const fifths = keySignature.fifths;
  const keyAccCount = showKeySignature ? Math.abs(fifths) : 0;
  const clefSize = dense ? 40 : 44;
  const clefWidth = showClef ? (dense ? 26 : 32) : 3;
  const keyStart = clefWidth + (dense ? 1 : 2);
  const keySpacing = dense ? 6.5 : compact ? 8 : 10;
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + (dense ? 3 : 6) : 0;
  const meterStart = keyStart + keyWidth;
  const meterWidth = showMeter ? (dense ? 18 : 24) : 0;
  const firstNoteX =
    showClef || showMeter
      ? Math.max(dense ? 14 : 22, meterStart + meterWidth + (dense ? 6 : 10))
      : dense
        ? 12
        : 20;
  const rightPadding = isLastMeasure ? (dense ? 12 : 18) : dense ? 8 : 14;
  const noteArea = Math.max(20, width - firstNoteX - rightPadding);

  const totalCapacity = meterTicks(meter);
  const usedTicks = entries.reduce((sum, entry) => sum + entryTicks(entry), 0);
  const effectiveDenominator = isPickup && usedTicks > 0 ? Math.max(usedTicks, 4) : totalCapacity;

  const displayedAccidentals = computeDisplayedAccidentals(entries, fifths, carriedTiePitch);
  const { top: meterTop, bottom: meterBottom } = meterParts(meter);

  // Precompute entry X positions so ties and lyrics align accurately
  const positions: number[] = [];
  let elapsed = 0;
  for (let i = 0; i < entries.length; i++) {
    positions.push(firstNoteX + (noteArea * elapsed) / effectiveDenominator);
    elapsed += entryTicks(entries[i]);
  }

  const noteFontSize = dense ? 38 : 44;
  const restFontSize = dense ? 36 : 40;
  const accFontSize = dense ? 24 : 28;
  const keyAccFontSize = dense ? 24 : 28;
  const timeSigSize =
    musicFont === 'Petaluma' ? (dense ? 24 : 28) : dense ? 34 : 40;
  const stemHeight = dense ? 26 : 30;

  return (
    <View
      style={[styles.staff, { height: totalHeight }]}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {/* Measure number & optional section badge */}
      {(measureNumber !== undefined || sectionLabel) && (
        <View pointerEvents="none" style={styles.topMetaRow}>
          {measureNumber !== undefined && (
            <Text style={styles.measureNum}>
              {isPickup ? 'Lấy đà' : String(measureNumber)}
            </Text>
          )}
          {sectionLabel ? (
            <View style={styles.sectionBadge}>
              <Text numberOfLines={1} style={styles.sectionBadgeText}>{sectionLabel}</Text>
            </View>
          ) : null}
        </View>
      )}

      {/* 5 horizontal staff lines */}
      {[0, 1, 2, 3, 4].map(line => (
        <View
          key={line}
          pointerEvents="none"
          style={[styles.line, { top: STAFF_TOP + 2 * STEP * line }]}
        />
      ))}

      {/* Right barline (double final barline on last measure) */}
      {isLastMeasure ? (
        <>
          <View pointerEvents="none" style={[styles.barline, { right: 5 }]} />
          <View pointerEvents="none" style={styles.finalBarline} />
        </>
      ) : (
        <View pointerEvents="none" style={styles.barline} />
      )}

      {/* Clef, key signature, and time signature (engraved using selected SMuFL music font) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {showClef && (
          <Text
            style={[
              styles.musicGlyph,
              smuflBox(musicFont, clefSize, STAFF_TOP + 36),
              { left: dense ? 2 : 4 },
            ]}
          >
            {'\uE050'}
          </Text>
        )}

        {showKeySignature &&
          keyAccCount > 0 &&
          Array.from({ length: keyAccCount }, (_, idx) => {
            const step = fifths > 0 ? SHARP_TREBLE_STEPS[idx] : FLAT_TREBLE_STEPS[idx];
            const y = pitchY(step);
            const glyph = fifths > 0 ? '\uE262' : '\uE260';
            return (
              <Text
                key={idx}
                style={[
                  styles.musicGlyph,
                  smuflBox(musicFont, keyAccFontSize, y),
                  { left: keyStart + idx * keySpacing },
                ]}
              >
                {glyph}
              </Text>
            );
          })}

        {showMeter && (
          <>
            <Text
              style={[
                styles.musicGlyph,
                styles.meterDigit,
                smuflBox(musicFont, timeSigSize, STAFF_TOP + 12),
                { left: meterStart, width: meterWidth },
              ]}
            >
              {timeSigGlyph(meterTop)}
            </Text>
            <Text
              style={[
                styles.musicGlyph,
                styles.meterDigit,
                smuflBox(musicFont, timeSigSize, STAFF_TOP + 36),
                { left: meterStart, width: meterWidth },
              ]}
            >
              {timeSigGlyph(meterBottom)}
            </Text>
          </>
        )}
      </View>

      {/* Verse numbers along left edge */}
      {showLyrics && showVerseNumbers && visibleVerses > 1 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: visibleVerses }, (_, vIdx) => (
            <Text
              key={vIdx}
              style={[
                styles.verseIndex,
                activeVerse === vIdx && styles.verseIndexActive,
                { top: LYRICS_TOP + vIdx * LYRIC_ROW_HEIGHT },
              ]}
            >
              {vIdx + 1}.
            </Text>
          ))}
        </View>
      )}

      {/* Background press area to select measure or tap-to-add note */}
      {(onAdd || onPressMeasure) && (
        <Pressable
          accessible={false}
          testID="staff-entry-area"
          style={[
            styles.tapArea,
            { top: STAFF_TOP - 26, height: (showLyrics ? LYRICS_TOP : totalHeight) - (STAFF_TOP - 26) },
          ]}
          onPressIn={event => {
            pressY.current = event.nativeEvent.locationY;
          }}
          onPress={event => {
            if (!onAdd) {
              onPressMeasure?.();
              return;
            }
            const localY = event.nativeEvent.locationY ?? pressY.current;
            pressY.current = undefined;
            if (localY === undefined || !Number.isFinite(localY)) return;
            const absoluteY = localY + (STAFF_TOP - 26);
            const rawStep = Math.round(10 - (absoluteY - STAFF_TOP) / STEP);
            const step = Math.min(INPUT_HIGHEST_STEP, Math.max(INPUT_LOWEST_STEP, rawStep));
            const alter = defaultAlterForStep(step, fifths);
            onAdd({ step, alter });
          }}
        />
      )}

      {/* Notes, rests, ties, chords above, and lyrics below */}
      {width > 0 &&
        entries.map((entry, index) => {
          const x = positions[index];
          const nextX = index + 1 < entries.length ? positions[index + 1] : width - rightPadding + 4;
          const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch.step);
          const active = index === selectedEntry;
          const durationMeta = DURATIONS.find(item => item.ticks === entry.duration);
          const stemUp = entry.pitch !== null && entry.pitch.step < 6;
          const displayedAcc = displayedAccidentals[index];
          const ledgers = entry.pitch !== null ? ledgerStepsFor(entry.pitch.step) : [];
          const isLineNote = entry.pitch !== null && Math.abs(entry.pitch.step) % 2 === 0;
          const flag = entry.pitch !== null ? flagGlyph(entry.duration, stemUp) : null;

          // Tie curve rendering
          const showTie =
            Boolean(entry.tieToNext && entry.pitch) &&
            (index + 1 === entries.length || samePitch(entry.pitch, entries[index + 1]?.pitch));
          const tieWidth = Math.max(10, nextX - x - 10);

          // Stem X coordinates relative to symbol box (width = 22, center = 11)
          const headWidth = dense ? 10.5 : 12;
          const stemLeft = stemUp ? 11 + headWidth / 2 - 1.5 : 11 - headWidth / 2;
          const stemTop = stemUp ? 36 - stemHeight : 36;
          const flagBaselineY = stemUp ? stemTop + 1 : stemTop + stemHeight - 1;

          return (
            <View key={index} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {/* Chord symbol above the staff */}
              {showChords && entry.chord ? (
                <Pressable
                  accessibilityRole={onSelectChord || onSelect ? 'button' : undefined}
                  accessibilityLabel={`Hợp âm ${entry.chord}`}
                  disabled={!onSelectChord && !onSelect}
                  onPress={() => (onSelectChord ?? onSelect)?.(index)}
                  style={[
                    styles.chordPill,
                    { left: Math.max(2, x - (dense ? 10 : 14)) },
                    active && styles.chordPillActive,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.chordText, dense && styles.chordTextDense]}
                  >
                    {entry.chord}
                  </Text>
                </Pressable>
              ) : null}

              {/* Note or rest symbol */}
              <Pressable
                disabled={!onSelect}
                accessible={!!onSelect}
                accessibilityRole={onSelect ? 'button' : undefined}
                accessibilityLabel={`${entry.pitch === null ? 'Dấu lặng' : pitchLabel(entry.pitch)} ${durationName(entry.duration, entry.dotted)}`}
                accessibilityState={{ selected: active }}
                onPress={() => onSelect?.(index)}
                style={[
                  styles.symbol,
                  { left: x - 11, top: y - 36 },
                  active && styles.selected,
                ]}
              >
                {entry.pitch === null ? (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <Text
                      style={[
                        styles.musicGlyph,
                        styles.restGlyph,
                        smuflBox(musicFont, restFontSize, 36),
                      ]}
                    >
                      {durationMeta?.rest}
                    </Text>
                    {entry.dotted && <View style={styles.restDot} />}
                  </View>
                ) : (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    {/* Displayed accidental */}
                    {displayedAcc !== null && (
                      <Text
                        style={[
                          styles.musicGlyph,
                          smuflBox(musicFont, accFontSize, 36),
                          { left: dense ? -8 : -10 },
                        ]}
                      >
                        {accidentalGlyph(displayedAcc)}
                      </Text>
                    )}

                    {/* Ledger lines (multi-level for low/high notes) */}
                    {ledgers.map(ledgerStep => (
                      <View
                        key={ledgerStep}
                        style={[
                          styles.ledger,
                          { top: 36 + (entry.pitch!.step - ledgerStep) * STEP },
                        ]}
                      />
                    ))}

                    {/* Engraved SMuFL Notehead */}
                    <Text
                      style={[
                        styles.musicGlyph,
                        styles.noteheadGlyph,
                        smuflBox(musicFont, noteFontSize, 36),
                      ]}
                    >
                      {noteheadGlyph(entry.duration)}
                    </Text>

                    {/* Augmentation dot */}
                    {entry.dotted && (
                      <View
                        style={[
                          styles.dot,
                          {
                            left: dense ? 17 : 19,
                            top: isLineNote ? 31 : 34,
                          },
                        ]}
                      />
                    )}

                    {/* Stem & Engraved SMuFL Flag */}
                    {entry.duration < 16 && (
                      <>
                        <View
                          style={[
                            styles.stem,
                            {
                              left: stemLeft,
                              top: stemTop,
                              height: stemHeight,
                            },
                          ]}
                        />
                        {flag && (
                          <Text
                            style={[
                              styles.musicGlyph,
                              smuflBox(musicFont, noteFontSize, flagBaselineY),
                              { left: stemLeft + 0.5 },
                            ]}
                          >
                            {flag}
                          </Text>
                        )}
                      </>
                    )}
                  </View>
                )}
              </Pressable>

              {/* Tie arc */}
              {showTie && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.tie,
                    stemUp ? styles.tieBelow : styles.tieAbove,
                    {
                      left: x + 5,
                      top: stemUp ? y + 6 : y - 16,
                      width: tieWidth,
                    },
                  ]}
                />
              )}

              {/* Lyrics rows below the staff */}
              {showLyrics &&
                entry.pitch !== null &&
                entry.lyrics &&
                entry.lyrics.length > 0 &&
                Array.from({ length: visibleVerses }, (_, vIdx) => {
                  const syllable = entry.lyrics?.[vIdx]?.trim();
                  if (!syllable) return null;
                  const leftBound = index === 0 ? 1 : (positions[index - 1] + x) / 2;
                  const rightBound =
                    index + 1 < entries.length ? (x + positions[index + 1]) / 2 : width - 1;
                  const boxLeft = leftBound + 1;
                  const boxWidth = Math.max(18, rightBound - leftBound - 2);
                  return (
                    <Pressable
                      key={vIdx}
                      disabled={!onSelect}
                      onPress={() => onSelect?.(index)}
                      style={[
                        styles.lyricCell,
                        {
                          left: boxLeft,
                          top: LYRICS_TOP + vIdx * LYRIC_ROW_HEIGHT,
                          width: boxWidth,
                        },
                        active && activeVerse === vIdx && styles.lyricCellActive,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.lyricText,
                          dense && styles.lyricTextDense,
                          active && styles.lyricTextActive,
                        ]}
                      >
                        {syllable}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          );
        })}
    </View>
  );
}

const { ink, accent, accentSoft, muted, gold } = palette;

const styles = StyleSheet.create({
  staff: {
    position: 'relative',
    width: '100%',
  },
  topMetaRow: {
    position: 'absolute',
    left: 4,
    top: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    zIndex: 2,
  },
  measureNum: {
    fontSize: 10,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 14,
  },
  sectionBadge: {
    backgroundColor: gold,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    maxWidth: 88,
  },
  sectionBadgeText: {
    fontSize: 10,
    fontFamily: fonts.strong,
    color: ink,
    lineHeight: 13,
  },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#657973',
  },
  barline: {
    position: 'absolute',
    right: 0,
    top: STAFF_TOP,
    width: 1,
    height: 49,
    backgroundColor: '#657973',
  },
  finalBarline: {
    position: 'absolute',
    right: 0,
    top: STAFF_TOP,
    width: 3,
    height: 49,
    backgroundColor: ink,
  },
  musicGlyph: {
    position: 'absolute',
    color: ink,
  },
  meterDigit: {
    textAlign: 'center',
  },
  tapArea: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  chordPill: {
    position: 'absolute',
    top: 16,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 5,
    zIndex: 5,
  },
  chordPillActive: {
    backgroundColor: accentSoft,
  },
  chordText: {
    color: accent,
    fontFamily: fonts.strong,
    fontSize: 12.5,
    lineHeight: 16,
  },
  chordTextDense: {
    fontSize: 11,
    lineHeight: 14,
  },
  symbol: {
    position: 'absolute',
    width: 22,
    height: 72,
    borderRadius: 6,
    zIndex: 4,
  },
  selected: {
    backgroundColor: accentSoft,
  },
  restGlyph: {
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  noteheadGlyph: {
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  restDot: {
    position: 'absolute',
    left: 18,
    top: 34,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ink,
  },
  ledger: {
    position: 'absolute',
    left: 2,
    right: 2,
    height: 1,
    backgroundColor: ink,
  },
  dot: {
    position: 'absolute',
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: ink,
  },
  stem: {
    position: 'absolute',
    width: 1.5,
    backgroundColor: ink,
  },
  tie: {
    position: 'absolute',
    height: 10,
    borderColor: ink,
    borderRadius: 12,
  },
  tieBelow: {
    borderBottomWidth: 1.8,
  },
  tieAbove: {
    borderTopWidth: 1.8,
  },
  verseIndex: {
    position: 'absolute',
    left: 4,
    fontSize: 10,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 18,
  },
  verseIndexActive: {
    color: accent,
  },
  lyricCell: {
    position: 'absolute',
    alignItems: 'center',
    borderRadius: 4,
    zIndex: 3,
  },
  lyricCellActive: {
    backgroundColor: accentSoft,
  },
  lyricText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    color: ink,
    textAlign: 'center',
  },
  lyricTextDense: {
    fontSize: 10.5,
    lineHeight: 16,
  },
  lyricTextActive: {
    color: accent,
    fontFamily: fonts.strong,
  },
});
