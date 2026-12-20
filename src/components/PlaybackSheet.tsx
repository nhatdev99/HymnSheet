import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PlaybackInstrument, PlaybackLoopRange, PlaybackRunMode } from '../score';
import type { ArpeggioPatternSetting, VolumeLevel } from '../services/displaySettings';
import { MAX_PLAYBACK_BPM, MIN_PLAYBACK_BPM } from '../services/playbackController';
import {
  AppIcon,
  AppleButton,
  AppleToggle,
  GroupedSection,
  hapticLight,
  hapticSelect,
  ListRow,
  MAX_FONT_SCALE_CHROME,
  radii,
  SegmentedControl,
  Sheet,
  spacing,
  StepperRow,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

const INSTRUMENTS: readonly { value: PlaybackInstrument; label: string }[] = [
  { value: 'piano', label: 'Piano' },
  { value: 'organ', label: 'Organ' },
  { value: 'guitar', label: 'Guitar' },
];

const ARPEGGIO_PATTERNS: readonly { value: ArpeggioPatternSetting; label: string }[] = [
  { value: 'up-down', label: 'Lên-xuống' },
  { value: 'ballad', label: 'Ballad' },
  { value: 'alberti', label: 'Cổ điển' },
  { value: 'guitar-strum', label: 'Quạt đàn' },
];

const VOLUME_LEVELS: readonly { value: VolumeLevel; label: string }[] = [
  { value: 'soft', label: 'Nhỏ' },
  { value: 'normal', label: 'Vừa' },
  { value: 'loud', label: 'Lớn' },
];

const RUN_MODES: readonly { value: PlaybackRunMode; label: string }[] = [
  { value: 'page', label: 'Trang nhạc' },
  { value: 'ribbon', label: 'Chạy nốt' },
];

const BPM_PRESETS = [60, 76, 92, 112] as const;

export type PlaybackControlsProps = {
  isPlaying: boolean;
  bpm: number;
  instrument: PlaybackInstrument;
  arpeggio: boolean;
  arpeggioPattern?: ArpeggioPatternSetting;
  melodyVolume?: VolumeLevel;
  chordVolume?: VolumeLevel;
  runMode: PlaybackRunMode;
  playMelody: boolean;
  playChords: boolean;
  playMetronome: boolean;
  countIn: boolean;
  tapAudition?: boolean;
  showTapAudition?: boolean;
  hasChords: boolean;
  activeMeasureIndex: number;
  totalMeasures: number;
  loopRange: PlaybackLoopRange | null;
  onTogglePlay: () => void;
  onPlayFromStart: () => void;
  onChangeBpm: (next: number) => void;
  onChangeInstrument: (next: PlaybackInstrument) => void;
  onToggleArpeggio: () => void;
  onChangeArpeggioPattern?: (next: ArpeggioPatternSetting) => void;
  onChangeMelodyVolume?: (next: VolumeLevel) => void;
  onChangeChordVolume?: (next: VolumeLevel) => void;
  onChangeRunMode: (next: PlaybackRunMode) => void;
  onToggleMelody: () => void;
  onToggleChords: () => void;
  onToggleMetronome: () => void;
  onToggleCountIn: () => void;
  onToggleTapAudition?: () => void;
  onChangeLoopRange: (next: PlaybackLoopRange | null) => void;
  onQuickGenerateChords?: () => void;
};

/**
 * Apple Music-style compact Mini Player bar, shown just above the Editor toolbar while playing.
 */
export function MiniPlayerBar({
  isPlaying,
  bpm,
  instrument,
  arpeggio,
  runMode,
  activeMeasureIndex,
  totalMeasures,
  onTogglePlay,
  onOpenSheet,
}: {
  isPlaying: boolean;
  bpm: number;
  instrument: PlaybackInstrument;
  arpeggio: boolean;
  runMode: PlaybackRunMode;
  activeMeasureIndex: number;
  totalMeasures: number;
  onTogglePlay: () => void;
  onOpenSheet: () => void;
}) {
  const { colors } = useAppTheme();
  const instLabel =
    instrument === 'organ' ? 'Organ' : instrument === 'guitar' ? 'Guitar' : 'Piano';

  return (
    <Pressable
      testID="mini-player-bar"
      onPress={() => {
        hapticLight();
        onOpenSheet();
      }}
      style={[
        styles.miniBar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.separator,
          borderBottomColor: colors.separator,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Mở bảng điều khiển nghe thử"
    >
      <Pressable
        testID="mini-player-toggle"
        onPress={e => {
          e.stopPropagation();
          hapticLight();
          onTogglePlay();
        }}
        hitSlop={6}
        style={({ pressed }) => [
          styles.miniPlayBtn,
          { backgroundColor: colors.tint },
          pressed && { opacity: 0.78 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Dừng phát' : 'Phát tiếp'}
      >
        <AppIcon
          name={isPlaying ? 'stop' : 'play'}
          size={16}
          color={colors.onTint}
        />
      </Pressable>

      <View style={styles.miniInfo}>
        <Text
          style={[styles.miniTitle, { color: colors.label }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
        >
          {instLabel}
          {arpeggio ? ' · Rải âm' : ''}
          {runMode === 'ribbon' ? ' · Chạy nốt' : ''}
        </Text>
        <Text
          style={[styles.miniSub, { color: colors.secondaryLabel }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
        >
          Nhịp độ {bpm} · Ô {activeMeasureIndex + 1}/{Math.max(1, totalMeasures)}
        </Text>
      </View>

      <View style={[styles.miniPill, { backgroundColor: colors.fill }]}>
        <AppIcon name="sliders" size={16} color={colors.tint} />
        <Text
          style={[styles.miniPillText, { color: colors.tint }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
        >
          Chỉnh
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * Apple HIG Playback Sheet — replaces horizontal scrolling chips and 24x24 steppers.
 */
export function PlaybackSheet({
  visible,
  onClose,
  ...props
}: PlaybackControlsProps & {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const maxIdx = Math.max(0, props.totalMeasures - 1);
  const tapTimesRef = useRef<number[]>([]);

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
        const bpm = Math.max(MIN_PLAYBACK_BPM, Math.min(MAX_PLAYBACK_BPM, Math.round(60000 / avgMs)));
        props.onChangeBpm(bpm);
      }
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Nghe thử & Đệm đàn"
      subtitle={`Ô ${props.activeMeasureIndex + 1}/${Math.max(1, props.totalMeasures)} · Nhịp độ ${props.bpm}`}
      doneLabel="Xong"
    >
      {/* Primary transport actions */}
      <View style={styles.transportRow}>
        <View style={{ flex: 1 }}>
          <AppleButton
            testID="playback-sheet-toggle"
            label={props.isPlaying ? 'Dừng phát' : 'Phát từ ô này'}
            icon={props.isPlaying ? 'stop' : 'play'}
            onPress={props.onTogglePlay}
          />
        </View>
        <AppleButton
          testID="playback-sheet-restart"
          label="Từ đầu"
          icon="restart"
          variant="tinted"
          onPress={props.onPlayFromStart}
        />
      </View>

      {/* Sound & Instrument */}
      <GroupedSection title="Âm thanh & Nhạc cụ">
        <View
          style={[
            styles.segmentPad,
            { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
          ]}
        >
          <SegmentedControl
            options={INSTRUMENTS}
            value={props.instrument}
            onChange={props.onChangeInstrument}
            testIDPrefix="playback-inst"
          />
        </View>

        <ListRow
          title="Giai điệu"
          trailing={
            <AppleToggle value={props.playMelody} onValueChange={props.onToggleMelody} />
          }
        />
        <ListRow
          title="Đệm hợp âm"
          subtitle={props.hasChords ? undefined : 'Bài hát chưa có hợp âm'}
          trailing={
            <AppleToggle value={props.playChords} onValueChange={props.onToggleChords} />
          }
        />
        <ListRow
          title="Đệm rải âm"
          subtitle="Rải từng nốt trong hợp âm thay vì đánh cùng lúc"
          trailing={
            <AppleToggle
              testID="playback-arpeggio-toggle"
              value={props.arpeggio}
              onValueChange={props.onToggleArpeggio}
            />
          }
        />

        {props.arpeggio && props.onChangeArpeggioPattern ? (
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>Kiểu rải âm</Text>
            <SegmentedControl
              options={ARPEGGIO_PATTERNS}
              value={props.arpeggioPattern ?? 'up-down'}
              onChange={props.onChangeArpeggioPattern}
              testIDPrefix="playback-arp-pattern"
            />
          </View>
        ) : null}

        {props.onChangeMelodyVolume ? (
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Âm lượng giai điệu
            </Text>
            <SegmentedControl
              options={VOLUME_LEVELS}
              value={props.melodyVolume ?? 'normal'}
              onChange={props.onChangeMelodyVolume}
            />
          </View>
        ) : null}

        {props.onChangeChordVolume ? (
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Âm lượng đệm đàn
            </Text>
            <SegmentedControl
              options={VOLUME_LEVELS}
              value={props.chordVolume ?? 'normal'}
              onChange={props.onChangeChordVolume}
            />
          </View>
        ) : null}

        {!props.hasChords && props.onQuickGenerateChords ? (
          <View style={styles.inlineActionPad}>
            <AppleButton
              label="Tự tạo hợp âm đệm"
              icon="sparkles"
              variant="tinted"
              onPress={props.onQuickGenerateChords}
            />
          </View>
        ) : null}

        <View
          style={[
            styles.segmentPad,
            { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
          ]}
        >
          <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
            Kiểu theo dõi nốt
          </Text>
          <SegmentedControl
            options={RUN_MODES}
            value={props.runMode}
            onChange={props.onChangeRunMode}
            testIDPrefix="playback-runmode"
          />
        </View>
      </GroupedSection>

      {/* Tempo & Tap Tempo */}
      <GroupedSection title="Nhịp độ">
        <StepperRow
          title="Tốc độ"
          valueLabel={`${props.bpm}`}
          onDecrement={() => props.onChangeBpm(Math.max(MIN_PLAYBACK_BPM, props.bpm - 4))}
          onIncrement={() => props.onChangeBpm(Math.min(MAX_PLAYBACK_BPM, props.bpm + 4))}
          decrementDisabled={props.bpm <= MIN_PLAYBACK_BPM}
          incrementDisabled={props.bpm >= MAX_PLAYBACK_BPM}
        />
        <View
          style={[
            styles.presetRow,
            { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
          ]}
        >
          {BPM_PRESETS.map(preset => {
            const active = Math.abs(props.bpm - preset) <= 2;
            return (
              <Pressable
                key={preset}
                onPress={() => {
                  hapticSelect();
                  props.onChangeBpm(preset);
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
                  style={[
                    styles.presetText,
                    { color: active ? colors.tint : colors.label },
                  ]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View
          style={[
            styles.inlineActionPad,
            { paddingTop: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
          ]}
        >
          <AppleButton
            testID="playback-tap-tempo"
            label="Chạm theo nhịp để đo tốc độ"
            icon="handTap"
            variant="tinted"
            onPress={handleTapTempo}
          />
        </View>
        <ListRow
          title="Đếm nhịp trước khi phát"
          trailing={
            <AppleToggle value={props.countIn} onValueChange={props.onToggleCountIn} />
          }
        />
        <ListRow
          title="Gõ nhịp"
          isLast={!props.showTapAudition}
          trailing={
            <AppleToggle value={props.playMetronome} onValueChange={props.onToggleMetronome} />
          }
        />
        {props.showTapAudition && props.onToggleTapAudition ? (
          <ListRow
            title="Tiếng đàn khi đặt nốt"
            isLast
            trailing={
              <AppleToggle
                value={Boolean(props.tapAudition)}
                onValueChange={props.onToggleTapAudition}
              />
            }
          />
        ) : null}
      </GroupedSection>

      {/* Loop Range */}
      <GroupedSection title="Lặp đoạn tập hát">
        <ListRow
          title="Lặp lại đoạn chọn"
          isLast={props.loopRange === null}
          trailing={
            <AppleToggle
              value={props.loopRange !== null}
              onValueChange={enabled => {
                if (enabled) {
                  const start = Math.min(props.activeMeasureIndex, maxIdx);
                  const end = Math.min(maxIdx, start + 3);
                  props.onChangeLoopRange({ startMeasure: start, endMeasure: end });
                } else {
                  props.onChangeLoopRange(null);
                }
              }}
            />
          }
        />
        {props.loopRange ? (
          <>
            <StepperRow
              title="Từ ô nhịp"
              valueLabel={`Ô ${props.loopRange.startMeasure + 1}`}
              onDecrement={() =>
                props.onChangeLoopRange({
                  startMeasure: Math.max(0, props.loopRange!.startMeasure - 1),
                  endMeasure: props.loopRange!.endMeasure,
                })
              }
              onIncrement={() => {
                const nextS = Math.min(maxIdx, props.loopRange!.startMeasure + 1);
                props.onChangeLoopRange({
                  startMeasure: nextS,
                  endMeasure: Math.max(nextS, props.loopRange!.endMeasure),
                });
              }}
              decrementDisabled={props.loopRange.startMeasure <= 0}
              incrementDisabled={props.loopRange.startMeasure >= maxIdx}
            />
            <StepperRow
              title="Đến ô nhịp"
              valueLabel={`Ô ${props.loopRange.endMeasure + 1}`}
              isLast
              onDecrement={() => {
                const nextE = Math.max(0, props.loopRange!.endMeasure - 1);
                props.onChangeLoopRange({
                  startMeasure: Math.min(props.loopRange!.startMeasure, nextE),
                  endMeasure: nextE,
                });
              }}
              onIncrement={() =>
                props.onChangeLoopRange({
                  startMeasure: props.loopRange!.startMeasure,
                  endMeasure: Math.min(maxIdx, props.loopRange!.endMeasure + 1),
                })
              }
              decrementDisabled={props.loopRange.endMeasure <= 0}
              incrementDisabled={props.loopRange.endMeasure >= maxIdx}
            />
          </>
        ) : null}
      </GroupedSection>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  miniBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  miniPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniInfo: {
    flex: 1,
    gap: 1,
  },
  miniTitle: {
    ...typeScale.subheadline,
    fontWeight: '600',
  },
  miniSub: {
    ...typeScale.caption1,
  },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    minHeight: 34,
    borderRadius: radii.pill,
  },
  miniPillText: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  transportRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentPad: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  subLabel: {
    ...typeScale.footnote,
    fontWeight: '500',
    paddingHorizontal: spacing.xs,
  },
  inlineActionPad: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  presetRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  presetChip: {
    flex: 1,
    minHeight: TOUCH_MIN - 6,
    borderRadius: radii.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    ...typeScale.subheadline,
    fontWeight: '600',
  },
});
