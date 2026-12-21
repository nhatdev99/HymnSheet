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
import Svg, { Circle, Line, Path } from 'react-native-svg';
import {
  getNativeTunerFrequency,
  isNativeAudioAvailable,
  startNativeTuner,
  stopNativeTuner,
} from '../../modules/hymnsheet-audio';
import {
  analyzeFrequency,
  detectPitchAutocorrelation,
  PitchReading,
  STANDARD_GUITAR_STRINGS,
} from '../music/tunerMath';
import { playMelodyNote, warmUpAudio } from '../services/audioEngine';
import { useKeepScreenAwake } from '../services/keepAwake';
import {
  AppIcon,
  AppleButton,
  GroupedSection,
  hapticLight,
  hapticSelect,
  hapticSuccess,
  MAX_FONT_SCALE_CHROME,
  radii,
  spacing,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

function TunerNeedleGauge({
  cents,
  inTune,
  active,
  tintColor,
  warnColor,
  mutedColor,
}: {
  cents: number;
  inTune: boolean;
  active: boolean;
  tintColor: string;
  warnColor: string;
  mutedColor: string;
}) {
  const clamped = Math.max(-50, Math.min(50, cents));
  const angleDeg = (clamped / 50) * 62; // -62 deg .. +62 deg
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = 130;
  const cy = 112;
  const r = 86;
  const x2 = cx + r * Math.cos(rad);
  const y2 = cy + r * Math.sin(rad);
  const needleCol = !active ? mutedColor : inTune ? tintColor : warnColor;

  return (
    <Svg width={260} height={124} viewBox="0 0 260 124">
      {/* Semicircle track */}
      <Path
        d="M 38 112 A 92 92 0 0 1 222 112"
        fill="none"
        stroke={mutedColor}
        strokeOpacity={0.28}
        strokeWidth={8}
        strokeLinecap="round"
      />
      {/* Center sweet-spot tick */}
      <Line
        x1={cx}
        y1={14}
        x2={cx}
        y2={30}
        stroke={tintColor}
        strokeWidth={3.2}
        strokeLinecap="round"
      />
      {/* Side ticks */}
      {[-40, -20, 20, 40].map(deg => {
        const a = ((deg - 90) * Math.PI) / 180;
        return (
          <Line
            key={deg}
            x1={cx + 80 * Math.cos(a)}
            y1={cy + 80 * Math.sin(a)}
            x2={cx + 94 * Math.cos(a)}
            y2={cy + 94 * Math.sin(a)}
            stroke={mutedColor}
            strokeOpacity={0.5}
            strokeWidth={2}
            strokeLinecap="round"
          />
        );
      })}
      {/* Needle */}
      <Line
        x1={cx}
        y1={cy}
        x2={x2}
        y2={y2}
        stroke={needleCol}
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <Circle cx={cx} cy={cy} r={7} fill={needleCol} />
    </Svg>
  );
}

export function TunerScreen({ onGoBack }: { onGoBack: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [listening, setListening] = useState(false);
  const [reading, setReading] = useState<PitchReading | null>(null);
  const [micError, setMicError] = useState('');
  const [playingString, setPlayingString] = useState<number | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const webStreamRef = useRef<MediaStream | null>(null);
  const webCtxRef = useRef<AudioContext | null>(null);
  const inTuneHapticRef = useRef(false);

  useKeepScreenAwake(listening);

  function stopMic() {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (isNativeAudioAvailable()) {
      stopNativeTuner();
    }
    if (webStreamRef.current) {
      webStreamRef.current.getTracks().forEach(t => t.stop());
      webStreamRef.current = null;
    }
    if (webCtxRef.current) {
      webCtxRef.current.close().catch(() => {});
      webCtxRef.current = null;
    }
    setListening(false);
    setReading(null);
    inTuneHapticRef.current = false;
  }

  useEffect(() => {
    warmUpAudio('guitar');
    return () => {
      stopMic();
    };
  }, []);

  async function startMic() {
    setMicError('');

    if (isNativeAudioAvailable()) {
      const ok = startNativeTuner();
      if (!ok) {
        setMicError(
          'Chưa truy cập được micro. Hãy cấp quyền Micro cho HymnSheet trong Cài đặt của máy, hoặc dùng 6 nút dây mẫu bên dưới.',
        );
        return;
      }
      setListening(true);
      pollTimerRef.current = setInterval(() => {
        const hz = getNativeTunerFrequency();
        const next = hz > 0 ? analyzeFrequency(hz) : null;
        setReading(next);
        if (next?.inTune && !inTuneHapticRef.current) {
          inTuneHapticRef.current = true;
          hapticSuccess();
        } else if (!next?.inTune) {
          inTuneHapticRef.current = false;
        }
      }, 85);
      return;
    }

    // Web microphone fallback
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        src.connect(analyser);

        webStreamRef.current = stream;
        webCtxRef.current = ctx;
        const buf = new Float32Array(analyser.fftSize);
        setListening(true);

        pollTimerRef.current = setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          const hz = detectPitchAutocorrelation(buf, ctx.sampleRate);
          setReading(hz ? analyzeFrequency(hz) : null);
        }, 90);
      } catch {
        setMicError(
          'Không mở được micro trên trình duyệt. Bạn vẫn có thể bấm 6 nút dây đàn mẫu bên dưới để lên dây bằng tai.',
        );
      }
      return;
    }

    setMicError('Thiết bị này chưa hỗ trợ thu micro. Hãy dùng 6 nút dây mẫu bên dưới.');
  }

  function handlePlayReferenceString(midi: number, num: number) {
    hapticSelect();
    setPlayingString(num);
    playMelodyNote(midi, 0.88, 'guitar', 2800, 0);
    setTimeout(() => {
      setPlayingString(prev => (prev === num ? null : prev));
    }, 1800);
  }

  const statusText = !listening
    ? 'Bấm "Bật micro lên dây" rồi gảy từng dây đàn'
    : !reading
      ? 'Đang lắng nghe… Hãy gảy rõ một dây đàn'
      : reading.inTune
        ? `Chuẩn dây ${reading.closestGuitarString.name}!`
        : reading.cents < 0
          ? `Hơi thấp (${reading.cents} cents) — vặn căng thêm`
          : `Hơi cao (+${reading.cents} cents) — nới nhẹ dây`;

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
            stopMic();
            onGoBack();
          }}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityRole="button"
        >
          <AppIcon name="back" size={20} color={colors.tint} weight="semibold" />
          <Text style={[styles.backText, { color: colors.tint }]}>Công cụ</Text>
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.label }]}>Lên dây Guitar</Text>
        <View style={styles.rightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Tuner Gauge Card */}
        <View style={[styles.gaugeCard, { backgroundColor: colors.surface }]}>
          <TunerNeedleGauge
            cents={reading?.cents ?? 0}
            inTune={Boolean(reading?.inTune)}
            active={Boolean(reading)}
            tintColor={colors.tint}
            warnColor={colors.warning}
            mutedColor={colors.secondaryLabel}
          />

          <Text
            style={[
              styles.noteBig,
              {
                color: reading
                  ? reading.inTune
                    ? colors.tint
                    : colors.label
                  : colors.tertiaryLabel,
              },
            ]}
          >
            {reading ? reading.noteName : '--'}
          </Text>

          <Text style={[styles.freqSub, { color: colors.secondaryLabel }]}>
            {reading
              ? `${reading.solfegeName} · ${reading.freqHz.toFixed(1)} Hz`
              : 'Chuẩn hòa âm 440 Hz'}
          </Text>

          <Text
            style={[
              styles.statusText,
              {
                color: reading?.inTune ? colors.tint : colors.secondaryLabel,
              },
            ]}
          >
            {statusText}
          </Text>

          {micError ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{micError}</Text>
          ) : null}

          <View style={styles.micBtnWrap}>
            <AppleButton
              testID="tuner-mic-toggle"
              label={listening ? 'Tắt micro' : 'Bật micro lên dây'}
              icon={listening ? 'stop' : 'volume'}
              variant={listening ? 'secondary' : 'primary'}
              onPress={() => {
                if (listening) stopMic();
                else startMic();
              }}
            />
          </View>
        </View>

        {/* 6 Reference Guitar Strings */}
        <GroupedSection
          title="Âm mẫu 6 dây Guitar (lên dây bằng tai)"
          footer="Chạm vào từng dây để nghe tiếng dây Guitar chuẩn ngân trong 3 giây."
        >
          <View style={styles.stringGrid}>
            {STANDARD_GUITAR_STRINGS.map(st => {
              const isPlaying = playingString === st.number;
              const isClosest = listening && reading?.closestGuitarString.number === st.number;
              const active = isPlaying || isClosest;
              return (
                <Pressable
                  key={st.number}
                  testID={`tuner-string-${st.number}`}
                  onPress={() => handlePlayReferenceString(st.midi, st.number)}
                  style={({ pressed }) => [
                    styles.stringBtn,
                    {
                      backgroundColor: active ? colors.tintSoft : colors.fillSecondary,
                      borderColor: active ? colors.tint : colors.separator,
                    },
                    pressed && { opacity: 0.72 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={st.label}
                >
                  <Text
                    style={[
                      styles.stringName,
                      { color: active ? colors.tint : colors.label },
                    ]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {st.name}
                  </Text>
                  <Text
                    style={[styles.stringNum, { color: colors.secondaryLabel }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    Dây {st.number}
                  </Text>
                </Pressable>
              );
            })}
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
  gaugeCard: {
    borderRadius: radii.sheet,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  noteBig: {
    fontSize: 48,
    lineHeight: 54,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  freqSub: {
    ...typeScale.footnote,
  },
  statusText: {
    ...typeScale.subheadline,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  errorText: {
    ...typeScale.footnote,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  micBtnWrap: {
    width: '100%',
    marginTop: spacing.md,
  },
  stringGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: spacing.md,
    gap: spacing.sm,
  },
  stringBtn: {
    width: '30%',
    flexGrow: 1,
    minHeight: 60,
    borderRadius: radii.button,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  stringName: {
    ...typeScale.headline,
  },
  stringNum: {
    ...typeScale.caption1,
  },
});
