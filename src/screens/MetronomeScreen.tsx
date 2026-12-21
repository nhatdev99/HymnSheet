import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playMetronomeClick, warmUpAudio } from '../services/audioEngine';
import { useKeepScreenAwake } from '../services/keepAwake';
import {
  AppIcon,
  AppleButton,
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

type MetronomeMeter = '2/4' | '3/4' | '4/4' | '6/8';

const METER_OPTIONS: readonly { value: MetronomeMeter; label: string }[] = [
  { value: '2/4', label: '2/4' },
  { value: '3/4', label: '3/4' },
  { value: '4/4', label: '4/4' },
  { value: '6/8', label: '6/8' },
];

const BPM_PRESETS = [60, 80, 100, 120] as const;

function beatsPerBar(meter: MetronomeMeter): number {
  return meter === '2/4' ? 2 : meter === '3/4' ? 3 : meter === '6/8' ? 6 : 4;
}

export function MetronomeScreen({ onGoBack }: { onGoBack: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [running, setRunning] = useState(false);
  const [bpm, setBpm] = useState(84);
  const [meter, setMeter] = useState<MetronomeMeter>('4/4');
  const [activeBeat, setActiveBeat] = useState(-1);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const beatRef = useRef(0);
  const tapTimesRef = useRef<number[]>([]);

  useKeepScreenAwake(running);

  useEffect(() => {
    warmUpAudio('piano');
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!running) {
      setActiveBeat(-1);
      return;
    }

    const total = beatsPerBar(meter);
    const intervalMs = meter === '6/8' ? Math.round(60000 / bpm / 2) : Math.round(60000 / bpm);

    const tick = () => {
      const idx = beatRef.current % total;
      beatRef.current = (idx + 1) % total;
      setActiveBeat(idx);
      playMetronomeClick(idx === 0, 0);
    };

    beatRef.current = 0;
    tick();
    timerRef.current = setInterval(tick, intervalMs);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [running, bpm, meter]);

  function adjustBpm(delta: number) {
    hapticSelect();
    setBpm(v => Math.max(40, Math.min(220, v + delta)));
  }

  function handleTapTempo() {
    const now = Date.now();
    const recent = tapTimesRef.current.filter(t => now - t < 2500);
    recent.push(now);
    if (recent.length > 6) recent.shift();
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      if (avgMs > 180) {
        setBpm(Math.max(40, Math.min(220, Math.round(60000 / avgMs))));
      }
    }
  }

  const totalBeats = beatsPerBar(meter);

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
            setRunning(false);
            onGoBack();
          }}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityRole="button"
        >
          <AppIcon name="back" size={20} color={colors.tint} weight="semibold" />
          <Text style={[styles.backText, { color: colors.tint }]}>Công cụ</Text>
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.label }]}>Máy gõ nhịp</Text>
        <View style={styles.rightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Beat Lights + BPM Display */}
        <View style={[styles.heroCard, { backgroundColor: colors.surface }]}>
          <View style={styles.beatRow}>
            {Array.from({ length: totalBeats }, (_, i) => {
              const lit = running && activeBeat === i;
              const isDownbeat = i === 0;
              return (
                <View
                  key={i}
                  style={[
                    styles.beatDot,
                    {
                      backgroundColor: lit
                        ? isDownbeat
                          ? colors.tint
                          : colors.warning
                        : colors.fill,
                      transform: [{ scale: lit ? 1.18 : 1 }],
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.beatNum,
                      { color: lit ? colors.onTint : colors.secondaryLabel },
                    ]}
                  >
                    {i + 1}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.bpmRow}>
            <Pressable
              testID="metronome-minus"
              onPress={() => adjustBpm(-4)}
              hitSlop={6}
              style={[styles.stepCircle, { backgroundColor: colors.fill }]}
              accessibilityLabel="Giảm tốc độ"
            >
              <AppIcon name="minus" size={22} color={colors.label} weight="semibold" />
            </Pressable>

            <View style={styles.bpmCenter}>
              <Text style={[styles.bpmNum, { color: colors.label }]}>{bpm}</Text>
              <Text style={[styles.bpmUnit, { color: colors.secondaryLabel }]}>nhịp / phút</Text>
            </View>

            <Pressable
              testID="metronome-plus"
              onPress={() => adjustBpm(4)}
              hitSlop={6}
              style={[styles.stepCircle, { backgroundColor: colors.fill }]}
              accessibilityLabel="Tăng tốc độ"
            >
              <AppIcon name="plus" size={22} color={colors.label} weight="semibold" />
            </Pressable>
          </View>

          <View style={styles.presetRow}>
            {BPM_PRESETS.map(pVal => {
              const active = Math.abs(bpm - pVal) <= 2;
              return (
                <Pressable
                  key={pVal}
                  onPress={() => {
                    hapticSelect();
                    setBpm(pVal);
                  }}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? colors.tintSoft : colors.fill,
                      borderColor: active ? colors.tint : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[styles.presetText, { color: active ? colors.tint : colors.label }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {pVal}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.mainActions}>
            <AppleButton
              testID="metronome-toggle"
              label={running ? 'Dừng gõ nhịp' : 'Bắt đầu gõ nhịp'}
              icon={running ? 'stop' : 'play'}
              onPress={() => setRunning(v => !v)}
            />
            <AppleButton
              testID="metronome-tap-tempo"
              label="Chạm theo nhịp để đo tốc độ"
              icon="handTap"
              variant="tinted"
              onPress={handleTapTempo}
            />
          </View>
        </View>

        <GroupedSection title="Số chỉ nhịp">
          <View style={styles.segPad}>
            <SegmentedControl
              options={METER_OPTIONS}
              value={meter}
              onChange={setMeter}
              testIDPrefix="metronome-meter"
            />
          </View>
        </GroupedSection>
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
  heroCard: {
    borderRadius: radii.sheet,
    padding: spacing.xl,
    gap: spacing.xl,
    alignItems: 'center',
  },
  beatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    minHeight: 54,
  },
  beatDot: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beatNum: {
    ...typeScale.headline,
  },
  bpmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxl,
  },
  stepCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bpmCenter: {
    alignItems: 'center',
    minWidth: 108,
  },
  bpmNum: {
    fontSize: 54,
    lineHeight: 60,
    fontWeight: '700',
  },
  bpmUnit: {
    ...typeScale.footnote,
  },
  presetRow: {
    flexDirection: 'row',
    width: '100%',
    gap: spacing.sm,
  },
  presetChip: {
    flex: 1,
    minHeight: TOUCH_MIN - 4,
    borderRadius: radii.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    ...typeScale.subheadline,
    fontWeight: '600',
  },
  mainActions: {
    width: '100%',
    gap: spacing.sm,
  },
  segPad: {
    padding: spacing.sm,
  },
});
