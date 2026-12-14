import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { fonts, palette } from './theme';

const STAFF_TOP = 62;
const STEP = 6;
const LYRICS_TOP = 152;
const LYRIC_ROW_HEIGHT = 24;

const pitchY = (step: number) => STAFF_TOP + (10 - step) * STEP;

function accidentalGlyph(alter: -1 | 0 | 1): string {
  if (alter === 1) return '\uE262';
  if (alter === -1) return '\uE260';
  return '\uE261';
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

export type StaffProps = {
  entries: Entry[];
  meter: Meter;
  keySignature: KeySignature;
  verseCount: number;
  selectedEntry: number | null;
  activeVerse?: number;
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
  onAdd,
  onSelect,
  onSelectChord,
  onPressMeasure,
}: StaffProps) {
  const [width, setWidth] = useState(0);
  const pressY = useRef<number | undefined>(undefined);

  const visibleVerses = Math.max(1, Math.min(4, verseCount));
  const totalHeight = LYRICS_TOP + visibleVerses * LYRIC_ROW_HEIGHT + 8;

  const fifths = keySignature.fifths;
  const keyAccCount = showKeySignature ? Math.abs(fifths) : 0;
  const clefWidth = showClef ? 32 : 4;
  const keyStart = clefWidth + 2;
  const keySpacing = compact ? 8 : 10;
  const keyWidth = keyAccCount > 0 ? keyAccCount * keySpacing + 6 : 0;
  const meterStart = keyStart + keyWidth;
  const meterWidth = showMeter ? 26 : 0;
  const firstNoteX = showClef || showMeter ? Math.max(24, meterStart + meterWidth + 10) : 24;
  const rightPadding = isLastMeasure ? 18 : 14;
  const noteArea = Math.max(24, width - firstNoteX - rightPadding);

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

      {/* Clef, key signature, and time signature */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {showClef && <Text style={styles.clef}>{'\uE050'}</Text>}

        {showKeySignature && keyAccCount > 0 && Array.from({ length: keyAccCount }, (_, idx) => {
          const step = fifths > 0 ? SHARP_TREBLE_STEPS[idx] : FLAT_TREBLE_STEPS[idx];
          const y = pitchY(step);
          const glyph = fifths > 0 ? '\uE262' : '\uE260';
          return (
            <Text
              key={idx}
              style={[
                styles.keyAccidental,
                {
                  left: keyStart + idx * keySpacing,
                  top:
                    Platform.OS === 'web'
                      ? y - (fifths > 0 ? 17 : 18)
                      : y - 49,
                },
              ]}
            >
              {glyph}
            </Text>
          );
        })}

        {showMeter && (
          <Text style={[styles.meter, { left: meterStart }]}>
            {meterTop}{'\n'}{meterBottom}
          </Text>
        )}
      </View>

      {/* Verse numbers along left edge */}
      {showVerseNumbers && visibleVerses > 1 && (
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
          style={[styles.tapArea, { top: STAFF_TOP - 28, height: LYRICS_TOP - (STAFF_TOP - 28) }]}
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
            const absoluteY = localY + (STAFF_TOP - 28);
            const rawStep = Math.round(10 - (absoluteY - STAFF_TOP) / STEP);
            const step = Math.min(INPUT_HIGHEST_STEP, Math.max(INPUT_LOWEST_STEP, rawStep));
            const alter = defaultAlterForStep(step, fifths);
            onAdd({ step, alter });
          }}
        />
      )}

      {/* Notes, rests, ties, chords above, and lyrics below */}
      {width > 0 && entries.map((entry, index) => {
        const x = positions[index];
        const nextX = index + 1 < entries.length ? positions[index + 1] : width - rightPadding + 4;
        const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch.step);
        const active = index === selectedEntry;
        const durationMeta = DURATIONS.find(item => item.ticks === entry.duration);
        const stemUp = entry.pitch !== null && entry.pitch.step < 6;
        const displayedAcc = displayedAccidentals[index];
        const ledgers = entry.pitch !== null ? ledgerStepsFor(entry.pitch.step) : [];
        const isLineNote = entry.pitch !== null && Math.abs(entry.pitch.step) % 2 === 0;

        // Tie curve rendering
        const showTie =
          Boolean(entry.tieToNext && entry.pitch) &&
          (index + 1 === entries.length || samePitch(entry.pitch, entries[index + 1]?.pitch));
        const tieWidth = Math.max(12, nextX - x - 10);

        return (
          <View key={index} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {/* Chord symbol above the staff */}
            {entry.chord ? (
              <Pressable
                accessibilityRole={onSelectChord || onSelect ? 'button' : undefined}
                accessibilityLabel={`Hợp âm ${entry.chord}`}
                disabled={!onSelectChord && !onSelect}
                onPress={() => (onSelectChord ?? onSelect)?.(index)}
                style={[
                  styles.chordPill,
                  { left: Math.max(4, x - 14) },
                  active && styles.chordPillActive,
                ]}
              >
                <Text numberOfLines={1} style={styles.chordText}>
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
                { left: x - 10, top: y - 36 },
                active && styles.selected,
              ]}
            >
              {entry.pitch === null ? (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Text style={styles.rest}>{durationMeta?.rest}</Text>
                  {entry.dotted && <View style={styles.restDot} />}
                </View>
              ) : (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  {/* Displayed accidental */}
                  {displayedAcc !== null && (
                    <Text
                      style={[
                        styles.noteAccidental,
                        displayedAcc === -1 && styles.noteAccidentalFlat,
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

                  {/* Notehead */}
                  <View style={[styles.head, entry.duration >= 8 && styles.hollow]} />

                  {/* Augmentation dot */}
                  {entry.dotted && (
                    <View
                      style={[
                        styles.dot,
                        { top: isLineNote ? 31 : 34 },
                      ]}
                    />
                  )}

                  {/* Stem and flags (1 flag for 1/8, 2 flags for 1/16) */}
                  {entry.duration < 16 && (
                    <View style={[styles.stem, stemUp ? styles.stemUp : styles.stemDown]}>
                      {entry.duration <= 2 && (
                        <View style={[styles.flag, stemUp ? styles.flagUp : styles.flagDown]} />
                      )}
                      {entry.duration === 1 && (
                        <View
                          style={[
                            styles.flag,
                            stemUp ? styles.flagUpSecond : styles.flagDownSecond,
                          ]}
                        />
                      )}
                    </View>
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
            {entry.pitch !== null && entry.lyrics && entry.lyrics.length > 0 && (
              Array.from({ length: visibleVerses }, (_, vIdx) => {
                const syllable = entry.lyrics?.[vIdx]?.trim();
                if (!syllable) return null;
                const leftBound = index === 0 ? 2 : (positions[index - 1] + x) / 2;
                const rightBound =
                  index + 1 < entries.length ? (x + positions[index + 1]) / 2 : width - 2;
                const boxLeft = leftBound + 1;
                const boxWidth = Math.max(20, rightBound - leftBound - 2);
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
                        active && styles.lyricTextActive,
                      ]}
                    >
                      {syllable}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </View>
        );
      })}
    </View>
  );
}

const { ink, paper, accent, accentSoft, muted, gold } = palette;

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
    gap: 6,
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
    maxWidth: 96,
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
  clef: {
    position: 'absolute',
    left: 4,
    top: Platform.OS === 'web' ? STAFF_TOP - 4 : STAFF_TOP + 36 - 89,
    color: ink,
    fontFamily: 'Bravura',
    fontSize: 44,
    lineHeight: Platform.OS === 'web' ? 74 : 178,
    includeFontPadding: false,
  },
  keyAccidental: {
    position: 'absolute',
    color: ink,
    fontFamily: 'Bravura',
    fontSize: 24,
    lineHeight: Platform.OS === 'web' ? 34 : 98,
    includeFontPadding: false,
  },
  meter: {
    position: 'absolute',
    top: STAFF_TOP - 1,
    color: ink,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
    textAlign: 'center',
    width: 24,
  },
  tapArea: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  chordPill: {
    position: 'absolute',
    top: 18,
    paddingHorizontal: 5,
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
    fontSize: 13,
    lineHeight: 17,
  },
  symbol: {
    position: 'absolute',
    width: 20,
    height: 72,
    borderRadius: 6,
    zIndex: 4,
  },
  selected: {
    backgroundColor: accentSoft,
  },
  rest: {
    position: 'absolute',
    color: ink,
    width: 20,
    top: Platform.OS === 'web' ? 14 : 36 - 73,
    textAlign: 'center',
    fontSize: 36,
    lineHeight: Platform.OS === 'web' ? 48 : 146,
    fontFamily: 'Bravura',
    includeFontPadding: false,
  },
  restDot: {
    position: 'absolute',
    left: 17,
    top: 34,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ink,
  },
  noteAccidental: {
    position: 'absolute',
    left: -12,
    top: Platform.OS === 'web' ? 19 : 36 - 47,
    color: ink,
    fontFamily: 'Bravura',
    fontSize: 23,
    lineHeight: Platform.OS === 'web' ? 34 : 94,
    includeFontPadding: false,
  },
  noteAccidentalFlat: {
    top: Platform.OS === 'web' ? 18 : 36 - 47,
  },
  ledger: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: ink,
  },
  head: {
    position: 'absolute',
    left: 4,
    top: 32,
    width: 12,
    height: 9,
    borderRadius: 6,
    backgroundColor: ink,
    transform: [{ rotate: '-18deg' }],
  },
  hollow: {
    backgroundColor: paper,
    borderColor: ink,
    borderWidth: 2,
  },
  dot: {
    position: 'absolute',
    left: 18,
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: ink,
  },
  stem: {
    position: 'absolute',
    width: 1.5,
    height: 30,
    backgroundColor: ink,
  },
  stemUp: {
    top: 7,
    right: 4,
  },
  stemDown: {
    top: 36,
    left: 4,
  },
  flag: {
    position: 'absolute',
    left: 0,
    width: 7,
    height: 11,
    borderRightWidth: 2,
    borderColor: ink,
    borderRadius: 6,
  },
  flagUp: {
    top: 0,
    borderTopWidth: 2,
    transform: [{ rotate: '-25deg' }],
  },
  flagUpSecond: {
    top: 6,
    borderTopWidth: 2,
    transform: [{ rotate: '-25deg' }],
  },
  flagDown: {
    bottom: 0,
    borderBottomWidth: 2,
    transform: [{ rotate: '25deg' }],
  },
  flagDownSecond: {
    bottom: 6,
    borderBottomWidth: 2,
    transform: [{ rotate: '25deg' }],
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
    left: 6,
    fontSize: 11,
    fontFamily: fonts.strong,
    color: muted,
    lineHeight: 20,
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
    lineHeight: 20,
    color: ink,
    textAlign: 'center',
  },
  lyricTextActive: {
    color: accent,
    fontFamily: fonts.strong,
  },
});
