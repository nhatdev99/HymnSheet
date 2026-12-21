import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { ChordDiagram } from '../components/ChordDiagram';
import { CIRCLE_OF_FIFTHS } from '../music/circleOfFifths';
import {
  AppIcon,
  GroupedSection,
  hapticLight,
  hapticSelect,
  MAX_FONT_SCALE_CHROME,
  radii,
  SegmentedControl,
  spacing,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, endDeg);
  const p3 = polarToCartesian(cx, cy, innerR, endDeg);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${outerR} ${outerR} 0 0 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${innerR} ${innerR} 0 0 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

export function CircleOfFifthsScreen({ onGoBack }: { onGoBack: () => void }) {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [selectedIndex, setSelectedIndex] = useState(0); // C / Am
  const [mode, setMode] = useState<'major' | 'minor'>('major');
  const [selectedChord, setSelectedChord] = useState('C');

  const activeEntry = CIRCLE_OF_FIFTHS[selectedIndex];
  const chords = mode === 'major' ? activeEntry.majorChords : activeEntry.minorChords;

  function handleSelectKey(index: number, nextMode: 'major' | 'minor') {
    hapticSelect();
    setSelectedIndex(index);
    setMode(nextMode);
    const entry = CIRCLE_OF_FIFTHS[index];
    setSelectedChord(nextMode === 'major' ? entry.majorShort : entry.minorShort);
  }

  const size = 286;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      {/* Apple NavBar */}
      <View
        style={[
          styles.navBar,
          {
            paddingTop: Platform.OS === 'ios' ? insets.top : spacing.xs,
            backgroundColor: colors.chromeBg,
            borderBottomColor: colors.separator,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            hapticLight();
            onGoBack();
          }}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityRole="button"
        >
          <AppIcon name="back" size={20} color={colors.tint} weight="semibold" />
          <Text style={[styles.backText, { color: colors.tint }]}>Công cụ</Text>
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.label }]} numberOfLines={1}>
          Vòng quãng 5 & Hợp âm
        </Text>
        <View style={styles.rightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Interactive SVG Circle of Fifths */}
        <View style={[styles.wheelCard, { backgroundColor: colors.surface }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {CIRCLE_OF_FIFTHS.map((entry, idx) => {
              const startDeg = idx * 30 - 15;
              const endDeg = idx * 30 + 15;
              const midDeg = idx * 30;
              const isSelectedMajor = selectedIndex === idx && mode === 'major';
              const isSelectedMinor = selectedIndex === idx && mode === 'minor';

              const majPos = polarToCartesian(cx, cy, 114, midDeg);
              const minPos = polarToCartesian(cx, cy, 72, midDeg);

              return (
                <G key={entry.fifths}>
                  {/* Outer Major ring */}
                  <Path
                    d={describeAnnularSector(cx, cy, 90, 138, startDeg, endDeg)}
                    fill={
                      isSelectedMajor
                        ? colors.tint
                        : isDark
                          ? '#2C2C2E'
                          : '#F2F2F7'
                    }
                    stroke={colors.surface}
                    strokeWidth={2}
                    onPress={() => handleSelectKey(idx, 'major')}
                  />
                  <SvgText
                    x={majPos.x}
                    y={majPos.y + 5}
                    fontSize={13}
                    fontWeight="700"
                    textAnchor="middle"
                    fill={isSelectedMajor ? colors.onTint : colors.label}
                    onPress={() => handleSelectKey(idx, 'major')}
                  >
                    {entry.majorShort}
                  </SvgText>

                  {/* Inner Minor ring */}
                  <Path
                    d={describeAnnularSector(cx, cy, 52, 88, startDeg, endDeg)}
                    fill={
                      isSelectedMinor
                        ? colors.tint
                        : isDark
                          ? '#1F2422'
                          : '#E8EFEA'
                    }
                    stroke={colors.surface}
                    strokeWidth={2}
                    onPress={() => handleSelectKey(idx, 'minor')}
                  />
                  <SvgText
                    x={minPos.x}
                    y={minPos.y + 4}
                    fontSize={10.5}
                    fontWeight="600"
                    textAnchor="middle"
                    fill={isSelectedMinor ? colors.onTint : colors.secondaryLabel}
                    onPress={() => handleSelectKey(idx, 'minor')}
                  >
                    {entry.minorShort}
                  </SvgText>
                </G>
              );
            })}

            {/* Center readout */}
            <Circle cx={cx} cy={cy} r={48} fill={colors.surface} />
            <SvgText
              x={cx}
              y={cy - 2}
              fontSize={18}
              fontWeight="700"
              textAnchor="middle"
              fill={colors.tint}
            >
              {mode === 'major' ? activeEntry.majorShort : activeEntry.minorShort}
            </SvgText>
            <SvgText
              x={cx}
              y={cy + 15}
              fontSize={10}
              textAnchor="middle"
              fill={colors.secondaryLabel}
            >
              {mode === 'major' ? 'Trưởng' : 'Thứ'}
            </SvgText>
          </Svg>

          <Text style={[styles.keySummary, { color: colors.label }]}>
            {mode === 'major' ? activeEntry.majorLabel : activeEntry.minorLabel} ·{' '}
            {activeEntry.signatureText}
          </Text>

          <View style={styles.modeToggleWrap}>
            <SegmentedControl
              options={[
                { value: 'major' as const, label: `Trưởng (${activeEntry.majorShort})` },
                { value: 'minor' as const, label: `Thứ (${activeEntry.minorShort})` },
              ]}
              value={mode}
              onChange={nextMode => handleSelectKey(selectedIndex, nextMode)}
            />
          </View>
        </View>

        {/* 7 Diatonic Chords in Key */}
        <GroupedSection
          title="7 hợp âm đi cùng trong giọng"
          footer="Chạm vào từng hợp âm để xem thế bấm Guitar, phím Piano và nghe tiếng đàn."
        >
          <View style={styles.chordGrid}>
            {chords.map(item => {
              const active = selectedChord === item.symbol;
              return (
                <Pressable
                  key={item.degree}
                  testID={`circle-chord-${item.symbol}`}
                  onPress={() => {
                    hapticSelect();
                    setSelectedChord(item.symbol);
                  }}
                  style={[
                    styles.chordChip,
                    {
                      backgroundColor: active ? colors.tint : colors.fillSecondary,
                    },
                  ]}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.chordDegree,
                      { color: active ? colors.onTint : colors.secondaryLabel },
                    ]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {item.degree}
                  </Text>
                  <Text
                    style={[
                      styles.chordSym,
                      { color: active ? colors.onTint : colors.label },
                    ]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {item.symbol}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GroupedSection>

        {/* Visual Guitar + Piano Chord Diagram */}
        <ChordDiagram symbol={selectedChord} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_MIN,
    minWidth: 84,
    gap: 2,
  },
  backText: {
    ...typeScale.body,
  },
  navTitle: {
    ...typeScale.headline,
    flex: 1,
    textAlign: 'center',
  },
  rightSpacer: {
    minWidth: 84,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: spacing.xxxl,
  },
  wheelCard: {
    borderRadius: radii.sheet,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.md,
  },
  keySummary: {
    ...typeScale.headline,
    textAlign: 'center',
  },
  modeToggleWrap: {
    width: '100%',
    maxWidth: 320,
  },
  chordGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: spacing.md,
    gap: spacing.sm,
  },
  chordChip: {
    minWidth: 74,
    flexGrow: 1,
    minHeight: 54,
    borderRadius: radii.button,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  chordDegree: {
    ...typeScale.caption2,
  },
  chordSym: {
    ...typeScale.headline,
  },
});
