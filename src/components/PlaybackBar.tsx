import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PlaybackInstrument, PlaybackLoopRange, PlaybackRunMode } from '../score';
import { MAX_PLAYBACK_BPM, MIN_PLAYBACK_BPM } from '../services/playbackController';
import { fonts, palette as p, SheetPalette } from '../theme';

type Props = {
  isPlaying: boolean;
  bpm: number;
  instrument: PlaybackInstrument;
  runMode: PlaybackRunMode;
  playMelody: boolean;
  playChords: boolean;
  playMetronome: boolean;
  arpeggio?: boolean;
  countIn: boolean;
  hasChords: boolean;
  tapAudition?: boolean;
  showTapAuditionToggle?: boolean;
  activeMeasureIndex: number;
  totalMeasures: number;
  loopRange: PlaybackLoopRange | null;
  /** Optional stage palette when rendered inside PerformanceScreen dark/sepia/light drawer */
  stagePalette?: SheetPalette;
  /** If true, renders expanded options directly (used inside PerformanceScreen's audio drawer) */
  alwaysExpanded?: boolean;
  onTogglePlay: () => void;
  onPlayFromStart: () => void;
  onChangeBpm: (next: number) => void;
  onChangeInstrument: (next: PlaybackInstrument) => void;
  onChangeRunMode: (next: PlaybackRunMode) => void;
  onToggleMelody: () => void;
  onToggleChords: () => void;
  onToggleMetronome: () => void;
  onToggleArpeggio?: () => void;
  onToggleCountIn: () => void;
  onToggleTapAudition?: () => void;
  onChangeLoopRange: (next: PlaybackLoopRange | null) => void;
  onQuickGenerateChords?: () => void;
};

const INSTRUMENTS: readonly { id: PlaybackInstrument; label: string }[] = [
  { id: 'piano', label: 'Piano' },
  { id: 'organ', label: 'Organ' },
  { id: 'guitar', label: 'Guitar' },
];

export function PlaybackBar({
  isPlaying,
  bpm,
  instrument,
  runMode,
  playMelody,
  playChords,
  playMetronome,
  arpeggio = false,
  countIn,
  hasChords,
  tapAudition = true,
  showTapAuditionToggle = false,
  activeMeasureIndex,
  totalMeasures,
  loopRange,
  stagePalette,
  alwaysExpanded = false,
  onTogglePlay,
  onPlayFromStart,
  onChangeBpm,
  onChangeInstrument,
  onChangeRunMode,
  onToggleMelody,
  onToggleChords,
  onToggleMetronome,
  onToggleArpeggio,
  onToggleCountIn,
  onToggleTapAudition,
  onChangeLoopRange,
  onQuickGenerateChords,
}: Props) {
  const [expanded, setExpanded] = useState(alwaysExpanded);
  const showOptions = alwaysExpanded || expanded;

  const isStage = Boolean(stagePalette);
  const bg = stagePalette ? 'transparent' : p.paper;
  const border = stagePalette ? stagePalette.chromeBorder : p.border;
  const textInk = stagePalette ? stagePalette.chromeText : p.ink;
  const textMuted = stagePalette ? stagePalette.chromeMuted : p.muted;
  const chipBg = stagePalette ? stagePalette.chromeButtonBg : p.input;
  const chipActiveBg = stagePalette ? stagePalette.chromeButtonActiveBg : p.accentSoft;
  const chipActiveBorder = stagePalette ? stagePalette.chromeButtonActiveBg : p.accent;
  const chipActiveText = stagePalette ? stagePalette.chromeButtonActiveText : p.accent;
  const primaryBg = stagePalette ? stagePalette.chromeButtonActiveBg : p.accent;
  const primaryText = stagePalette ? stagePalette.chromeButtonActiveText : '#ffffff';

  const isRibbon = runMode === 'ribbon';
  const hasExtraActive = playMetronome || !playMelody || loopRange !== null;
  const maxIdx = Math.max(0, totalMeasures - 1);

  function handleStartQuickLoop() {
    const start = Math.max(0, Math.min(maxIdx, activeMeasureIndex));
    const end = Math.min(maxIdx, start + Math.min(3, maxIdx - start));
    onChangeLoopRange({ startMeasure: start, endMeasure: end });
  }

  function shiftLoopStart(delta: number) {
    if (!loopRange) return;
    const nextStart = Math.max(0, Math.min(loopRange.endMeasure, loopRange.startMeasure + delta));
    onChangeLoopRange({ startMeasure: nextStart, endMeasure: loopRange.endMeasure });
  }

  function shiftLoopEnd(delta: number) {
    if (!loopRange) return;
    const nextEnd = Math.max(loopRange.startMeasure, Math.min(maxIdx, loopRange.endMeasure + delta));
    onChangeLoopRange({ startMeasure: loopRange.startMeasure, endMeasure: nextEnd });
  }

  return (
    <View
      testID="playback-bar"
      style={[
        styles.container,
        !isStage && styles.cardSurface,
        { backgroundColor: bg, borderColor: border },
      ]}
    >
      {/* Row 1: Compact 1-line primary playback strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.primaryRow}
      >
        <Pressable
          testID="playback-toggle-btn"
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Dừng phát nhạc' : 'Nghe thử và chạy nốt'}
          onPress={onTogglePlay}
          style={({ pressed }) => [
            styles.playBtn,
            {
              backgroundColor: isPlaying ? p.danger : primaryBg,
              borderColor: isPlaying ? p.danger : primaryBg,
            },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={isPlaying ? 'stop' : 'play'}
            size={14}
            color={isPlaying ? '#ffffff' : primaryText}
          />
          <Text
            style={[
              styles.playBtnText,
              { color: isPlaying ? '#ffffff' : primaryText },
            ]}
          >
            {isPlaying ? 'Dừng' : 'Nghe thử'}
          </Text>
        </Pressable>

        {(activeMeasureIndex > 0 || isPlaying) && (
          <Pressable
            testID="playback-from-start-btn"
            accessibilityRole="button"
            accessibilityLabel="Phát từ đầu bài"
            onPress={onPlayFromStart}
            style={({ pressed }) => [
              styles.iconOnlyBtn,
              { backgroundColor: chipBg, borderColor: border },
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="play-skip-back" size={14} color={textInk} />
          </Pressable>
        )}

        {/* Quick toggle between Page View and Continuous Running Notes Ribbon */}
        <Pressable
          testID="playback-run-mode-btn"
          accessibilityRole="button"
          accessibilityLabel={
            isRibbon ? 'Chuyển về xem Trang nhạc nhiều dòng' : 'Chuyển sang chế độ Chạy nốt ngang'
          }
          accessibilityState={{ selected: isRibbon }}
          onPress={() => onChangeRunMode(isRibbon ? 'page' : 'ribbon')}
          style={({ pressed }) => [
            styles.chip,
            {
              backgroundColor: isRibbon ? chipActiveBg : chipBg,
              borderColor: isRibbon ? chipActiveBorder : border,
            },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={isRibbon ? 'albums-outline' : 'film-outline'}
            size={13.5}
            color={isRibbon ? chipActiveText : textInk}
          />
          <Text style={[styles.chipText, { color: isRibbon ? chipActiveText : textInk }]}>
            {isRibbon ? 'Trang nhạc' : 'Chạy nốt'}
          </Text>
        </Pressable>

        <View style={[styles.sep, { backgroundColor: border }]} />

        {/* 3 Real-Instrument selectors */}
        {INSTRUMENTS.map(item => {
          const selected = instrument === item.id;
          return (
            <Pressable
              key={item.id}
              testID={`playback-inst-${item.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChangeInstrument(item.id)}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: selected ? chipActiveBg : chipBg,
                  borderColor: selected ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: selected ? chipActiveText : textInk },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}

        {!alwaysExpanded && (
          <>
            <View style={[styles.sep, { backgroundColor: border }]} />
            <Pressable
              testID="playback-expand-btn"
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'Thu gọn tùy chỉnh nghe thử' : 'Mở rộng tùy chỉnh nghe thử'}
              accessibilityState={{ expanded }}
              onPress={() => setExpanded(v => !v)}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: showOptions || hasExtraActive ? chipActiveBg : chipBg,
                  borderColor: showOptions || hasExtraActive ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="options-outline"
                size={14}
                color={showOptions || hasExtraActive ? chipActiveText : textInk}
              />
              {hasExtraActive && !showOptions && (
                <View style={[styles.activeDot, { backgroundColor: chipActiveText }]} />
              )}
            </Pressable>
          </>
        )}
      </ScrollView>

      {/* Row 2: Expandable rehearsal controls */}
      {showOptions && (
        <View style={[styles.optionsArea, { borderTopColor: border }]}>
          {/* Tempo + Independent Melody / Accompaniment / Count-In / Metronome */}
          <View style={styles.optionsWrap}>
            <View style={[styles.tempoGroup, { backgroundColor: chipBg, borderColor: border }]}>
              <Text style={[styles.tempoLabel, { color: textMuted }]}>Tốc độ</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Giảm tốc độ"
                disabled={bpm <= MIN_PLAYBACK_BPM}
                onPress={() => onChangeBpm(bpm - 4)}
                style={[styles.stepBtn, bpm <= MIN_PLAYBACK_BPM && styles.disabled]}
              >
                <Ionicons name="remove" size={14} color={textInk} />
              </Pressable>
              <Text testID="playback-bpm-value" style={[styles.tempoValue, { color: textInk }]}>
                {bpm}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tăng tốc độ"
                disabled={bpm >= MAX_PLAYBACK_BPM}
                onPress={() => onChangeBpm(bpm + 4)}
                style={[styles.stepBtn, bpm >= MAX_PLAYBACK_BPM && styles.disabled]}
              >
                <Ionicons name="add" size={14} color={textInk} />
              </Pressable>
            </View>

            <Pressable
              testID="playback-melody-toggle"
              accessibilityRole="button"
              accessibilityState={{ selected: playMelody }}
              onPress={onToggleMelody}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: playMelody ? chipActiveBg : chipBg,
                  borderColor: playMelody ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="musical-note-outline"
                size={13.5}
                color={playMelody ? chipActiveText : textInk}
              />
              <Text style={[styles.chipText, { color: playMelody ? chipActiveText : textInk }]}>
                Giai điệu
              </Text>
            </Pressable>

            <Pressable
              testID="playback-chords-toggle"
              accessibilityRole="button"
              accessibilityState={{ selected: playChords }}
              onPress={onToggleChords}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: playChords ? chipActiveBg : chipBg,
                  borderColor: playChords ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="musical-notes-outline"
                size={13.5}
                color={playChords ? chipActiveText : textInk}
              />
              <Text style={[styles.chipText, { color: playChords ? chipActiveText : textInk }]}>
                Đệm đàn
              </Text>
            </Pressable>

            <Pressable
              testID="playback-countin-toggle"
              accessibilityRole="button"
              accessibilityState={{ selected: countIn }}
              onPress={onToggleCountIn}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: countIn ? chipActiveBg : chipBg,
                  borderColor: countIn ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="timer-outline"
                size={13.5}
                color={countIn ? chipActiveText : textInk}
              />
              <Text style={[styles.chipText, { color: countIn ? chipActiveText : textInk }]}>
                Đếm vào
              </Text>
            </Pressable>

            <Pressable
              testID="playback-metronome-toggle"
              accessibilityRole="button"
              accessibilityState={{ selected: playMetronome }}
              onPress={onToggleMetronome}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: playMetronome ? chipActiveBg : chipBg,
                  borderColor: playMetronome ? chipActiveBorder : border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="stopwatch-outline"
                size={13.5}
                color={playMetronome ? chipActiveText : textInk}
              />
              <Text style={[styles.chipText, { color: playMetronome ? chipActiveText : textInk }]}>
                Gõ nhịp
              </Text>
            </Pressable>

            {onToggleArpeggio && (
              <Pressable
                testID="playback-arpeggio-toggle"
                accessibilityRole="button"
                accessibilityState={{ selected: arpeggio }}
                onPress={onToggleArpeggio}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: arpeggio ? chipActiveBg : chipBg,
                    borderColor: arpeggio ? chipActiveBorder : border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="musical-notes-outline"
                  size={13.5}
                  color={arpeggio ? chipActiveText : textInk}
                />
                <Text style={[styles.chipText, { color: arpeggio ? chipActiveText : textInk }]}>
                  Rải âm
                </Text>
              </Pressable>
            )}

            {showTapAuditionToggle && onToggleTapAudition && (
              <Pressable
                testID="playback-tap-audition-toggle"
                accessibilityRole="button"
                accessibilityState={{ selected: tapAudition }}
                onPress={onToggleTapAudition}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: tapAudition ? chipActiveBg : chipBg,
                    borderColor: tapAudition ? chipActiveBorder : border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={tapAudition ? 'volume-medium-outline' : 'volume-mute-outline'}
                  size={13.5}
                  color={tapAudition ? chipActiveText : textInk}
                />
                <Text style={[styles.chipText, { color: tapAudition ? chipActiveText : textInk }]}>
                  Tiếng đặt nốt
                </Text>
              </Pressable>
            )}
          </View>

          {/* 1-tap auto-generate accompaniment chords if score currently has none */}
          {playChords && !hasChords && onQuickGenerateChords && (
            <Pressable
              testID="playback-auto-chords-prompt"
              accessibilityRole="button"
              onPress={onQuickGenerateChords}
              style={({ pressed }) => [
                styles.autoChordPrompt,
                { backgroundColor: chipActiveBg, borderColor: chipActiveBorder },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="sparkles-outline" size={13.5} color={chipActiveText} />
              <Text style={[styles.autoChordPromptText, { color: chipActiveText }]}>
                Bản nhạc chưa có hợp âm đệm · Bấm để tự tạo ngay
              </Text>
            </Pressable>
          )}

          {/* A-B Section Loop controls */}
          <View style={styles.optionsWrap}>
            {!loopRange ? (
              <Pressable
                testID="playback-loop-enable"
                accessibilityRole="button"
                accessibilityLabel="Bật lặp đoạn tập hát"
                onPress={handleStartQuickLoop}
                style={({ pressed }) => [
                  styles.chip,
                  { backgroundColor: chipBg, borderColor: border },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="repeat-outline" size={14} color={textInk} />
                <Text style={[styles.chipText, { color: textInk }]}>
                  Lặp đoạn (từ ô {activeMeasureIndex + 1})
                </Text>
              </Pressable>
            ) : (
              <View style={styles.loopRow}>
                <View style={[styles.tempoGroup, { backgroundColor: chipActiveBg, borderColor: chipActiveBorder }]}>
                  <Ionicons name="repeat" size={13.5} color={chipActiveText} />
                  <Text style={[styles.chipText, { color: chipActiveText }]}>Đầu ô</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Giảm ô đầu vòng lặp"
                    disabled={loopRange.startMeasure <= 0}
                    onPress={() => shiftLoopStart(-1)}
                    style={[styles.stepBtn, loopRange.startMeasure <= 0 && styles.disabled]}
                  >
                    <Ionicons name="remove" size={13} color={chipActiveText} />
                  </Pressable>
                  <Text style={[styles.tempoValue, { color: chipActiveText }]}>
                    {loopRange.startMeasure + 1}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tăng ô đầu vòng lặp"
                    disabled={loopRange.startMeasure >= loopRange.endMeasure}
                    onPress={() => shiftLoopStart(1)}
                    style={[
                      styles.stepBtn,
                      loopRange.startMeasure >= loopRange.endMeasure && styles.disabled,
                    ]}
                  >
                    <Ionicons name="add" size={13} color={chipActiveText} />
                  </Pressable>
                </View>

                <View style={[styles.tempoGroup, { backgroundColor: chipActiveBg, borderColor: chipActiveBorder }]}>
                  <Text style={[styles.chipText, { color: chipActiveText }]}>Đến ô</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Giảm ô cuối vòng lặp"
                    disabled={loopRange.endMeasure <= loopRange.startMeasure}
                    onPress={() => shiftLoopEnd(-1)}
                    style={[
                      styles.stepBtn,
                      loopRange.endMeasure <= loopRange.startMeasure && styles.disabled,
                    ]}
                  >
                    <Ionicons name="remove" size={13} color={chipActiveText} />
                  </Pressable>
                  <Text style={[styles.tempoValue, { color: chipActiveText }]}>
                    {loopRange.endMeasure + 1}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tăng ô cuối vòng lặp"
                    disabled={loopRange.endMeasure >= maxIdx}
                    onPress={() => shiftLoopEnd(1)}
                    style={[styles.stepBtn, loopRange.endMeasure >= maxIdx && styles.disabled]}
                  >
                    <Ionicons name="add" size={13} color={chipActiveText} />
                  </Pressable>
                </View>

                <Pressable
                  testID="playback-loop-clear"
                  accessibilityRole="button"
                  accessibilityLabel="Tắt lặp đoạn"
                  onPress={() => onChangeLoopRange(null)}
                  style={({ pressed }) => [
                    styles.chip,
                    { backgroundColor: chipBg, borderColor: border },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="close-circle-outline" size={14} color={textMuted} />
                  <Text style={[styles.chipText, { color: textMuted }]}>Tắt lặp</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  cardSurface: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  primaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingRight: 2,
  },
  playBtn: {
    minHeight: 33,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  playBtnText: {
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 16,
  },
  iconOnlyBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chipText: {
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 16,
  },
  sep: {
    width: 1,
    height: 20,
    marginHorizontal: 1,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 1,
  },
  optionsArea: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 7,
  },
  optionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  autoChordPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  autoChordPromptText: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
    lineHeight: 16,
  },
  loopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  tempoGroup: {
    minHeight: 32,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tempoLabel: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
    marginRight: 2,
  },
  tempoValue: {
    minWidth: 26,
    textAlign: 'center',
    fontFamily: fonts.strong,
    fontSize: 12.5,
  },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.72,
  },
});
