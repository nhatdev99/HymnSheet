import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DURATIONS, Entry, HIGHEST_PITCH, Meter, pitchName } from './score';
import { palette } from './theme';

const STAFF_TOP = 35;
const STEP = 6;
const HEIGHT = 116;
const FIRST_NOTE = 71;
const pitchY = (pitch: number) => STAFF_TOP + (10 - pitch) * STEP;

type Props = {
  entries: Entry[];
  meter: Meter;
  selectedEntry: number | null;
  onAdd?: (pitch: number) => void;
  onSelect?: (index: number) => void;
};

export function Staff({ entries, meter, selectedEntry, onAdd, onSelect }: Props) {
  const [width, setWidth] = useState(0);
  const pressY = useRef<number | undefined>(undefined);
  const noteArea = Math.max(0, width - FIRST_NOTE - 16);
  let elapsed = 0;

  return (
    <View style={styles.staff} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {[0, 1, 2, 3, 4].map(line => (
        <View key={line} pointerEvents="none" style={[styles.line, { top: STAFF_TOP + 2 * STEP * line }]} />
      ))}
      <View pointerEvents="none" style={styles.barline} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Text style={styles.clef}>{'\uE050'}</Text>
        <Text style={styles.meter}>{meter}{'\n'}4</Text>
      </View>
      {onAdd && <Pressable
        accessible={false}
        testID="staff-entry-area"
        style={StyleSheet.absoluteFill}
        onPressIn={event => { pressY.current = event.nativeEvent.locationY; }}
        onPress={event => {
          // React Native Web supplies local coordinates on the responder event.
          const y = event.nativeEvent.locationY ?? pressY.current;
          pressY.current = undefined;
          if (y === undefined || !Number.isFinite(y)) return;
          const pitch = Math.round(10 - (y - STAFF_TOP) / STEP);
          onAdd(Math.min(HIGHEST_PITCH, Math.max(0, pitch)));
        }}
      />}
      {width > 0 && entries.map((entry, index) => {
        const x = FIRST_NOTE + noteArea * elapsed / (meter * 4);
        elapsed += entry.duration;
        const y = entry.pitch === null ? pitchY(6) : pitchY(entry.pitch);
        const active = index === selectedEntry;
        const duration = DURATIONS.find(item => item.ticks === entry.duration);
        const stemUp = entry.pitch !== null && entry.pitch < 6;
        return (
          <Pressable
            key={index}
            disabled={!onSelect}
            accessible={!!onSelect}
            accessibilityRole={onSelect ? 'button' : undefined}
            accessibilityLabel={`${entry.pitch === null ? 'Dấu lặng' : pitchName(entry.pitch)} ${duration?.name}`}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect?.(index)}
            style={[styles.symbol, { left: x - 9, top: y - 36 }, active && styles.selected]}
          >
            {entry.pitch === null ? (
              <Text pointerEvents="none" style={styles.rest}>{duration?.rest}</Text>
            ) : (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {(entry.pitch === 0 || entry.pitch === 12) && <View style={styles.ledger} />}
                <View style={[styles.head, entry.duration >= 8 && styles.hollow]} />
                {entry.duration < 16 && (
                  <View style={[styles.stem, stemUp ? styles.stemUp : styles.stemDown]}>
                    {entry.duration === 2 && <View style={[styles.flag, stemUp ? styles.flagUp : styles.flagDown]} />}
                  </View>
                )}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const { ink, paper, accentSoft } = palette;
const styles = StyleSheet.create({
  staff: { height: HEIGHT, position: 'relative' },
  line: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#657973' },
  barline: { position: 'absolute', right: 0, top: STAFF_TOP, width: 1, height: 49, backgroundColor: '#657973' },
  clef: { position: 'absolute', left: 7, top: 31, color: ink, fontFamily: 'Bravura', fontSize: 46, lineHeight: 78, includeFontPadding: false },
  meter: { position: 'absolute', left: 40, top: 34, color: ink, fontSize: 21, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
  symbol: { position: 'absolute', width: 18, height: 72, borderRadius: 6 },
  selected: { backgroundColor: accentSoft },
  rest: { position: 'absolute', color: ink, width: 18, top: 14, textAlign: 'center', fontSize: 38, lineHeight: 48, fontFamily: 'Bravura', includeFontPadding: false },
  ledger: { position: 'absolute', left: 0, right: 0, top: 36, height: 1, backgroundColor: ink },
  head: { position: 'absolute', left: 3, top: 32, width: 12, height: 9, borderRadius: 6, backgroundColor: ink, transform: [{ rotate: '-18deg' }] },
  hollow: { backgroundColor: paper, borderColor: ink, borderWidth: 2 },
  stem: { position: 'absolute', width: 1.5, height: 30, backgroundColor: ink },
  stemUp: { top: 7, right: 3 },
  stemDown: { top: 36, left: 3 },
  flag: { position: 'absolute', left: 0, width: 7, height: 12, borderRightWidth: 2, borderColor: ink, borderRadius: 6 },
  flagUp: { top: 0, borderTopWidth: 2, transform: [{ rotate: '-25deg' }] },
  flagDown: { bottom: 0, borderBottomWidth: 2, transform: [{ rotate: '25deg' }] },
});
