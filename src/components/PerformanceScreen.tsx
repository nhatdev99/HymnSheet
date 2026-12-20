import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  GestureResponderEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  applyPerformanceTransform,
  computeAutoScrollPxPerSec,
  keyLabel,
  MAX_CAPO_FRET,
  MAX_SCROLL_SPEED,
  MIN_SCROLL_SPEED,
  parseTempoBpm,
  PlaybackCursor,
  PlaybackFrame,
  PlaybackLoopRange,
  Score,
  scoreHasAnyChords,
  shortKeyLabel,
  suggestGuitarCapos,
} from '../score';
import {
  DisplaySettings,
  MEASURES_PER_ROW_OPTIONS,
  STAFF_SCALE_OPTIONS,
  volumeLevelToGain,
} from '../services/displaySettings';
import { playPitchPipe } from '../services/audioEngine';
import { useKeepScreenAwake } from '../services/keepAwake';
import {
  DEFAULT_PERFORMANCE_PREFS,
  loadPerformancePrefs,
  PerformancePrefs,
  savePerformancePrefs,
} from '../services/performanceStorage';
import {
  ActiveChordState,
  clampPlaybackBpm,
  CountInState,
  PlaybackController,
} from '../services/playbackController';
import { fonts, SHEET_THEMES, STAGE_THEME_OPTIONS, StageThemeId } from '../theme';
import { CoachTipBanner } from './CoachTipBanner';
import { PlaybackSheet } from './PlaybackSheet';
import { AppIcon, hapticLight, hapticSelect, TOUCH_MIN } from '../ui';
import { RunningNotesHandle, RunningNotesView } from './RunningNotesView';
import { ScoreSheet } from './ScoreSheet';

type DrawerKind = 'tone' | 'display' | 'queue' | 'audio' | null;

type Props = {
  queue: Score[];
  initialIndex: number;
  queueTitle?: string;
  displaySettings: DisplaySettings;
  onChangeDisplaySettings: (next: DisplaySettings) => void;
  onSaveTransposedScore: (next: Score) => void;
  onEditScore: (scoreId: string) => void;
  onClose: () => void;
};

function themeIconName(id: StageThemeId): keyof typeof Ionicons.glyphMap {
  if (id === 'dark') return 'moon-outline';
  if (id === 'sepia') return 'book-outline';
  return 'sunny-outline';
}

export function PerformanceScreen({
  queue,
  initialIndex,
  queueTitle,
  displaySettings,
  onChangeDisplaySettings,
  onSaveTransposedScore,
  onEditScore,
  onClose,
}: Props) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isCompact = windowWidth < 520;
  const isLandscape = windowWidth > windowHeight;

  useKeepScreenAwake(true);

  const [currentIndex, setCurrentIndex] = useState(() =>
    Math.max(0, Math.min(queue.length - 1, initialIndex)),
  );
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind>(null);
  const [semitones, setSemitones] = useState(0);
  const [capoFret, setCapoFret] = useState(0);
  const [savedNotice, setSavedNotice] = useState('');
  const [autoScrolling, setAutoScrolling] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [edgeFlash, setEdgeFlash] = useState<'left' | 'right' | null>(null);
  const [prefs, setPrefs] = useState<PerformancePrefs>(DEFAULT_PERFORMANCE_PREFS);

  // Playback state & 60fps controller (uses live-transposed soundingScore!)
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingPosition, setPlayingPosition] = useState<PlaybackCursor | null>(null);
  const [activeChord, setActiveChord] = useState<ActiveChordState | null>(null);
  const [countInState, setCountInState] = useState<CountInState | null>(null);
  const [playbackBpm, setPlaybackBpm] = useState(84);
  const [loopRange, setLoopRange] = useState<PlaybackLoopRange | null>(null);

  // Zero-re-render animated progress bar & non-stuttering auto-scroll refs
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ribbonRef = useRef<RunningNotesHandle | null>(null);
  const playheadX = useRef(new Animated.Value(0)).current;
  const measurePositionsRef = useRef<Record<number, { positions: number[]; width: number }>>({});
  const progressAnim = useRef(new Animated.Value(0)).current;
  const exactScrollYRef = useRef(0);
  const lastDispatchedYRef = useRef(0);
  const autoScrollingRef = useRef(false);
  const showTopRef = useRef(false);
  const viewportHRef = useRef(windowHeight);
  const contentHRef = useRef(windowHeight);
  const sheetOffsetYRef = useRef(0);
  const measureRowYRef = useRef<Record<number, number>>({});
  const lastScrolledRowYRef = useRef<number | null>(null);
  const playbackRef = useRef<PlaybackController | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!playbackRef.current) {
    playbackRef.current = new PlaybackController({
      onStateChange: playing => {
        setIsPlaying(playing);
        if (!playing) lastScrolledRowYRef.current = null;
      },
      onCursorChange: cursor => setPlayingPosition(cursor),
      onActiveChordChange: chord => setActiveChord(chord),
      onCountInChange: ci => setCountInState(ci),
      onFrame: (frame: PlaybackFrame | null) => {
        ribbonRef.current?.updateFrame(frame);
        if (!frame) return;
        const info = measurePositionsRef.current[frame.measureIndex];
        if (!info || info.width <= 0) return;
        const { positions, width: barW } = info;
        if (positions.length === 0 || frame.entryIndex < 0) {
          playheadX.setValue(Math.max(4, (barW - 8) * frame.entryProgress));
          return;
        }
        const idx = Math.max(0, Math.min(positions.length - 1, frame.entryIndex));
        const xStart = positions[idx];
        const xEnd = idx + 1 < positions.length ? positions[idx + 1] : Math.max(xStart + 8, barW - 8);
        playheadX.setValue(xStart + (xEnd - xStart) * frame.entryProgress);
      },
    });
  }

  useEffect(() => {
    autoScrollingRef.current = autoScrolling;
  }, [autoScrolling]);

  useEffect(() => {
    loadPerformancePrefs().then(setPrefs);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') {
        playbackRef.current?.stop(true);
      }
    });
    return () => {
      sub.remove();
      playbackRef.current?.stop(false);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const safeIndex = Math.max(0, Math.min(queue.length - 1, currentIndex));
  const currentScore = queue[safeIndex];
  const sp = SHEET_THEMES[prefs.stageTheme];

  const transformed = useMemo(() => {
    if (!currentScore) return null;
    return applyPerformanceTransform(currentScore, semitones, capoFret);
  }, [currentScore, semitones, capoFret]);

  const hasChords = useMemo(
    () => (transformed ? scoreHasAnyChords(transformed.soundingScore) : false),
    [transformed],
  );

  const capoSuggestions = useMemo(() => {
    if (!transformed) return [];
    return suggestGuitarCapos(transformed.soundingKey);
  }, [transformed]);

  const detectedBpm = useMemo(
    () => parseTempoBpm(currentScore?.tempo),
    [currentScore?.tempo],
  );

  useEffect(() => {
    setPlaybackBpm(detectedBpm ?? 84);
  }, [detectedBpm, safeIndex]);

  useEffect(() => {
    if (transformed) {
      playbackRef.current?.updateScore(transformed.soundingScore);
    }
  }, [transformed]);

  useEffect(() => {
    playbackRef.current?.setBpm(playbackBpm);
  }, [playbackBpm]);

  useEffect(() => {
    playbackRef.current?.setInstrument(displaySettings.playbackInstrument);
  }, [displaySettings.playbackInstrument]);

  useEffect(() => {
    playbackRef.current?.setAccompanimentStyle(
      displaySettings.playbackArpeggio ? 'arpeggio' : 'block',
    );
  }, [displaySettings.playbackArpeggio]);

  useEffect(() => {
    playbackRef.current?.setArpeggioPattern(displaySettings.playbackArpeggioPattern);
  }, [displaySettings.playbackArpeggioPattern]);

  useEffect(() => {
    playbackRef.current?.setVolumeBalance(
      volumeLevelToGain(displaySettings.playbackMelodyVolume),
      volumeLevelToGain(displaySettings.playbackChordVolume),
    );
  }, [displaySettings.playbackMelodyVolume, displaySettings.playbackChordVolume]);

  useEffect(() => {
    playbackRef.current?.setPlayMelody(displaySettings.playbackMelody);
  }, [displaySettings.playbackMelody]);

  useEffect(() => {
    playbackRef.current?.setPlayChords(displaySettings.playbackChords);
  }, [displaySettings.playbackChords]);

  useEffect(() => {
    playbackRef.current?.setPlayMetronome(displaySettings.playbackMetronome);
  }, [displaySettings.playbackMetronome]);

  useEffect(() => {
    playbackRef.current?.setLoopRange(loopRange);
  }, [loopRange]);

  // Gently follow currently playing system row when playback is active (Page mode)
  useEffect(() => {
    if (!isPlaying || !playingPosition || displaySettings.playbackRunMode === 'ribbon') return;
    const rowY = measureRowYRef.current[playingPosition.measureIndex];
    if (rowY === undefined) return;
    if (lastScrolledRowYRef.current !== null && Math.abs(rowY - lastScrolledRowYRef.current) < 4) {
      return;
    }
    lastScrolledRowYRef.current = rowY;
    const maxScroll = Math.max(0, contentHRef.current - viewportHRef.current);
    const targetY = Math.max(0, Math.min(maxScroll, sheetOffsetYRef.current + rowY - 72));
    exactScrollYRef.current = targetY;
    lastDispatchedYRef.current = targetY;
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    updateProgressBar(targetY, maxScroll);
  }, [isPlaying, playingPosition, displaySettings.playbackRunMode]);

  function handleTogglePlayback() {
    const ctrl = playbackRef.current;
    if (!ctrl || !transformed) return;
    if (isPlaying) {
      ctrl.stop(true);
      return;
    }
    autoScrollingRef.current = false;
    setAutoScrolling(false);
    ctrl.start({
      score: transformed.soundingScore,
      bpm: playbackBpm,
      instrument: displaySettings.playbackInstrument,
      accompanimentStyle: displaySettings.playbackArpeggio ? 'arpeggio' : 'block',
      arpeggioPattern: displaySettings.playbackArpeggioPattern,
      melodyGain: volumeLevelToGain(displaySettings.playbackMelodyVolume),
      chordGain: volumeLevelToGain(displaySettings.playbackChordVolume),
      playMelody: displaySettings.playbackMelody,
      playChords: displaySettings.playbackChords,
      playMetronome: displaySettings.playbackMetronome,
      countIn: displaySettings.playbackCountIn,
      startMeasureIndex: playingPosition?.measureIndex ?? 0,
      loopRange,
    });
  }

  function handlePlayFromStart() {
    const ctrl = playbackRef.current;
    if (!ctrl || !transformed) return;
    autoScrollingRef.current = false;
    setAutoScrolling(false);
    ctrl.start({
      score: transformed.soundingScore,
      bpm: playbackBpm,
      instrument: displaySettings.playbackInstrument,
      accompanimentStyle: displaySettings.playbackArpeggio ? 'arpeggio' : 'block',
      arpeggioPattern: displaySettings.playbackArpeggioPattern,
      melodyGain: volumeLevelToGain(displaySettings.playbackMelodyVolume),
      chordGain: volumeLevelToGain(displaySettings.playbackChordVolume),
      playMelody: displaySettings.playbackMelody,
      playChords: displaySettings.playbackChords,
      playMetronome: displaySettings.playbackMetronome,
      countIn: displaySettings.playbackCountIn,
      startMeasureIndex: 0,
      loopRange,
    });
  }

  function syncBackToTopFlag(y: number) {
    const next = y > 40;
    if (next !== showTopRef.current) {
      showTopRef.current = next;
      setShowBackToTop(next);
    }
  }

  function updateProgressBar(y: number, maxScroll: number) {
    const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, y / maxScroll)) : 0;
    progressAnim.setValue(ratio);
    syncBackToTopFlag(y);
  }

  function updatePrefs(patch: Partial<PerformancePrefs>) {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      savePerformancePrefs(next).catch(() => {});
      return next;
    });
  }

  function switchSong(targetIndex: number) {
    playbackRef.current?.stop(true);
    setLoopRange(null);
    measureRowYRef.current = {};
    lastScrolledRowYRef.current = null;
    const clamped = Math.max(0, Math.min(queue.length - 1, targetIndex));
    setCurrentIndex(clamped);
    setSemitones(0);
    setCapoFret(0);
    setSavedNotice('');
    autoScrollingRef.current = false;
    setAutoScrolling(false);
    setActiveDrawer(null);
    exactScrollYRef.current = 0;
    lastDispatchedYRef.current = 0;
    updateProgressBar(0, 1);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function triggerEdgeFlash(side: 'left' | 'right') {
    setEdgeFlash(side);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setEdgeFlash(null), 240);
  }

  function scrollToTop() {
    autoScrollingRef.current = false;
    setAutoScrolling(false);
    exactScrollYRef.current = 0;
    lastDispatchedYRef.current = 0;
    updateProgressBar(0, 1);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function stepPage(direction: -1 | 1) {
    autoScrollingRef.current = false;
    setAutoScrolling(false);
    const maxScroll = Math.max(0, contentHRef.current - viewportHRef.current);
    const delta = Math.max(180, Math.round(viewportHRef.current * 0.85));
    const targetY = Math.max(0, Math.min(maxScroll, exactScrollYRef.current + direction * delta));
    exactScrollYRef.current = targetY;
    lastDispatchedYRef.current = targetY;
    updateProgressBar(targetY, maxScroll);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    triggerEdgeFlash(direction > 0 ? 'right' : 'left');
  }

  function handleSheetTap(event: GestureResponderEvent) {
    if (activeDrawer !== null) {
      setActiveDrawer(null);
      return;
    }
    const pageX = event.nativeEvent.pageX ?? event.nativeEvent.locationX ?? windowWidth / 2;
    if (prefs.edgeTapPageTurn) {
      if (pageX >= windowWidth * 0.8) {
        stepPage(1);
        return;
      }
      if (pageX <= windowWidth * 0.2) {
        stepPage(-1);
        return;
      }
    }
    setControlsVisible(v => !v);
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const vh = event.nativeEvent.layoutMeasurement.height;
    const ch = event.nativeEvent.contentSize.height;
    viewportHRef.current = vh;
    contentHRef.current = ch;

    // Never overwrite exactScrollYRef with stale async native offsets while auto-scrolling!
    if (autoScrollingRef.current) return;

    const y = event.nativeEvent.contentOffset.y;
    exactScrollYRef.current = y;
    lastDispatchedYRef.current = y;
    const maxScroll = Math.max(0, ch - vh);
    updateProgressBar(y, maxScroll);
  }

  // Silky-smooth 60/120fps requestAnimationFrame auto-scroll loop with ZERO React re-renders
  useEffect(() => {
    if (!autoScrolling || !currentScore) return;
    autoScrollingRef.current = true;
    lastDispatchedYRef.current = exactScrollYRef.current;

    let rafId: number | null = null;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!autoScrollingRef.current) return;
      if (lastTs === 0) {
        lastTs = ts;
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Clamp frame delta to <= 50ms to prevent sudden jumps after brief UI work
      const dtSec = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const maxScroll = Math.max(0, contentHRef.current - viewportHRef.current);
      if (maxScroll <= 4 || exactScrollYRef.current >= maxScroll - 0.5) {
        autoScrollingRef.current = false;
        setAutoScrolling(false);
        return;
      }

      const pxPerSec = computeAutoScrollPxPerSec({
        scrollableDistancePx: maxScroll,
        measureCount: currentScore.measures.length,
        meter: currentScore.meter,
        bpm: detectedBpm,
        speedMultiplier: prefs.scrollSpeed,
      });

      const nextY = Math.min(maxScroll, exactScrollYRef.current + pxPerSec * dtSec);
      exactScrollYRef.current = nextY;

      // Dispatch scrollTo only when accumulated delta reaches at least 0.5pt (clean Retina sub-pixel)
      if (nextY - lastDispatchedYRef.current >= 0.5 || nextY >= maxScroll) {
        lastDispatchedYRef.current = nextY;
        scrollRef.current?.scrollTo({ y: nextY, animated: false });
        updateProgressBar(nextY, maxScroll);
      }

      if (nextY >= maxScroll - 0.5) {
        autoScrollingRef.current = false;
        setAutoScrolling(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      autoScrollingRef.current = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [autoScrolling, currentScore, detectedBpm, prefs.scrollSpeed]);

  function adjustScrollSpeed(delta: number) {
    const next = Math.max(
      MIN_SCROLL_SPEED,
      Math.min(MAX_SCROLL_SPEED, Math.round((prefs.scrollSpeed + delta) * 10) / 10),
    );
    updatePrefs({ scrollSpeed: next });
  }

  function handleSaveTransposed() {
    if (!transformed || semitones === 0) return;
    onSaveTransposedScore({
      ...transformed.soundingScore,
      updatedAt: Date.now(),
    });
    setSemitones(0);
    setSavedNotice(`Đã lưu giọng ${keyLabel(transformed.soundingKey)} vào bản nhạc.`);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setSavedNotice(''), 2800);
  }

  function toggleDrawer(kind: Exclude<DrawerKind, null>) {
    setActiveDrawer(prev => (prev === kind ? null : kind));
  }

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  if (!currentScore || !transformed) {
    return (
      <SafeAreaView style={[styles.emptyRoot, { backgroundColor: sp.screenBg }]}>
        <StatusBar barStyle={sp.statusBarStyle} />
        <Text style={[styles.emptyText, { color: sp.ink }]}>
          Chưa có bản nhạc nào trong danh sách trình diễn.
        </Text>
        <Pressable
          onPress={onClose}
          style={[styles.chromeBtn, { backgroundColor: sp.chromeButtonActiveBg }]}
        >
          <Ionicons name="chevron-back" size={16} color={sp.chromeButtonActiveText} />
          <Text style={[styles.chromeBtnText, { color: sp.chromeButtonActiveText }]}>
            Quay lại
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const soundingKeyText = keyLabel(transformed.soundingKey);
  const toneButtonLabel =
    capoFret > 0
      ? `${shortKeyLabel(transformed.soundingKey)}·C${capoFret}`
      : semitones !== 0
        ? `${shortKeyLabel(transformed.soundingKey)}${semitones > 0 ? `+${semitones}` : semitones}`
        : shortKeyLabel(transformed.soundingKey);

  const hasMultipleSongs = queue.length > 1;
  const topPad = controlsVisible ? (isCompact ? 56 : 60) : 10;
  const bottomPad = controlsVisible ? (activeDrawer ? 280 : 90) : 32;

  const toneActive = activeDrawer === 'tone' || semitones !== 0 || capoFret > 0;
  const displayActive = activeDrawer === 'display';
  const queueActive = activeDrawer === 'queue';

  return (
    <SafeAreaView
      testID="performance-screen"
      style={[styles.root, { backgroundColor: sp.screenBg }]}
    >
      <View style={styles.innerStage}>
        <StatusBar barStyle={sp.statusBarStyle} />

        {/* Zero-re-render hairline reading progress bar */}
        <View pointerEvents="none" style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                width: progressWidth,
                backgroundColor: sp.chord,
              },
            ]}
          />
        </View>

        {/* Main full-screen scrollable sheet canvas */}
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: topPad,
              paddingBottom: bottomPad,
              paddingHorizontal: isLandscape ? 18 : 6,
            },
          ]}
          decelerationRate="normal"
          onScroll={handleScroll}
          onScrollBeginDrag={() => {
            if (autoScrollingRef.current) {
              autoScrollingRef.current = false;
              setAutoScrolling(false);
            }
          }}
          onLayout={e => {
            viewportHRef.current = e.nativeEvent.layout.height;
          }}
          onContentSizeChange={(_w, h) => {
            contentHRef.current = h;
          }}
          scrollEventThrottle={32}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessible={false}
            testID="performance-sheet-tap"
            onPress={handleSheetTap}
            style={styles.sheetTapSurface}
          >
            {/* Printed sheet masthead */}
            <View style={styles.masthead}>
              {hasMultipleSongs && (
                <Text style={[styles.queueBadge, { color: sp.muted }]}>
                  {queueTitle ? `${queueTitle} · ` : ''}Bài {safeIndex + 1} / {queue.length}
                </Text>
              )}
              <Text style={[styles.songTitle, { color: sp.ink }]}>
                {currentScore.title.trim() || 'Bản nhạc chưa đặt tên'}
              </Text>
              <View style={styles.metaRow}>
                <Text style={[styles.metaChip, { color: sp.chord, backgroundColor: sp.keyBadgeBg }]}>
                  {soundingKeyText}
                  {semitones !== 0 ? ` (${semitones > 0 ? `+${semitones}` : semitones})` : ''}
                </Text>
                {capoFret > 0 && transformed.capoShapeKey ? (
                  <Text
                    testID="capo-active-badge"
                    style={[
                      styles.metaChip,
                      { color: sp.sectionText, backgroundColor: sp.sectionBg },
                    ]}
                  >
                    Capo {capoFret} · thế {shortKeyLabel(transformed.capoShapeKey)}
                  </Text>
                ) : null}
                <Text style={[styles.metaPlain, { color: sp.muted }]}>
                  Nhịp {currentScore.meter}
                </Text>
                {currentScore.tempo ? (
                  <Text style={[styles.metaPlain, { color: sp.muted }]}>
                    · {currentScore.tempo}
                  </Text>
                ) : null}
                {currentScore.composer ? (
                  <Text style={[styles.metaPlain, { color: sp.muted }]}>
                    · {currentScore.composer}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Read-only PDF-fitted sheet OR continuous horizontal Running Notes Ribbon */}
            <View
              style={{ width: '100%' }}
              onLayout={e => {
                sheetOffsetYRef.current = e.nativeEvent.layout.y;
              }}
            >
              {displaySettings.playbackRunMode === 'ribbon' ? (
                <RunningNotesView
                  ref={ribbonRef}
                  score={transformed.displayScore}
                  isPlaying={isPlaying}
                  playMelody={displaySettings.playbackMelody}
                  playChords={displaySettings.playbackChords}
                  activeMeasure={playingPosition?.measureIndex ?? 0}
                  playingPosition={playingPosition}
                  activeChord={activeChord}
                  countIn={countInState}
                  loopRange={loopRange}
                  displaySettings={displaySettings}
                  sheetPalette={sp}
                  onSelectMeasure={mIdx => {
                    if (isPlaying) playbackRef.current?.seekToMeasure(mIdx);
                  }}
                />
              ) : (
                <>
                  {countInState && (
                    <View
                      testID="performance-count-in-banner"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: sp.keyBadgeBg,
                        borderColor: sp.chord,
                        borderWidth: 1,
                        borderRadius: 10,
                        paddingVertical: 6,
                        paddingHorizontal: 14,
                        marginBottom: 8,
                        alignSelf: 'center',
                      }}
                    >
                      <Text style={{ color: sp.chord, fontFamily: fonts.strong, fontSize: 14 }}>
                        Đếm nhịp vào: {countInState.beat} / {countInState.total}
                      </Text>
                    </View>
                  )}
                  <ScoreSheet
                    score={transformed.displayScore}
                    viewMode="system"
                    activeMeasure={0}
                    selectedEntry={null}
                    playingPosition={playingPosition}
                    playingChord={activeChord}
                    playheadX={playheadX}
                    loopRange={loopRange}
                    displaySettings={displaySettings}
                    sheetPalette={sp}
                    fitToWidth={displaySettings.fitToWidth}
                    readOnly
                    onPressMeasureInReadOnly={
                      isPlaying ? mIdx => playbackRef.current?.seekToMeasure(mIdx) : undefined
                    }
                    onMeasureRowLayout={(indices, y) => {
                      for (const idx of indices) {
                        measureRowYRef.current[idx] = y;
                      }
                    }}
                    onMeasurePositionsLayout={(mIdx, pos, w) => {
                      measurePositionsRef.current[mIdx] = { positions: pos, width: w };
                    }}
                  />
                </>
              )}
            </View>
          </Pressable>
        </ScrollView>

        {/* Subtle page-turn edge feedback flash */}
        {edgeFlash && (
          <View
            pointerEvents="none"
            style={[
              styles.edgeFlash,
              edgeFlash === 'left' ? styles.edgeFlashLeft : styles.edgeFlashRight,
              { backgroundColor: sp.chord },
            ]}
          />
        )}

        {/* Subtle floating button to bring controls back when hidden */}
        {!controlsVisible && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hiện thanh công cụ trình diễn"
            testID="performance-show-controls"
            onPress={() => setControlsVisible(true)}
            style={[
              styles.revealPill,
              { backgroundColor: sp.chromeBg, borderColor: sp.chromeBorder },
            ]}
          >
            <Ionicons
              name={isPlaying ? 'volume-high' : autoScrolling ? 'pause' : 'ellipsis-horizontal'}
              size={15}
              color={sp.chromeText}
            />
            <Text style={[styles.revealPillText, { color: sp.chromeText }]}>
              {isPlaying ? 'Đang phát' : autoScrolling ? 'Đang cuộn' : 'Công cụ'}
            </Text>
          </Pressable>
        )}

        {/* Top Floating Bar */}
        {controlsVisible && (
          <View
            testID="performance-top-bar"
            style={[
              styles.topBar,
              { backgroundColor: sp.chromeBg, borderBottomColor: sp.chromeBorder },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                hapticLight();
                onClose();
              }}
              style={[styles.chromeBtn, { backgroundColor: sp.chromeButtonBg }]}
            >
              <AppIcon name="back" size={16} color={sp.chromeText} weight="semibold" />
              <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>Xong</Text>
            </Pressable>

            <View style={styles.topCenter}>
              <Text numberOfLines={1} style={[styles.topTitle, { color: sp.chromeText }]}>
                {currentScore.title.trim() || 'Bản nhạc chưa đặt tên'}
              </Text>
              {hasMultipleSongs && (
                <Text style={[styles.topSub, { color: sp.chromeMuted }]}>
                  Bài {safeIndex + 1}/{queue.length}
                </Text>
              )}
            </View>

            <View style={styles.topRight}>
              {hasMultipleSongs && (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Bài trước"
                    disabled={safeIndex === 0}
                    onPress={() => switchSong(safeIndex - 1)}
                    style={[
                      styles.chromeBtn,
                      { backgroundColor: sp.chromeButtonBg },
                      safeIndex === 0 && styles.btnDisabled,
                    ]}
                  >
                    <Ionicons name="chevron-back" size={15} color={sp.chromeText} />
                    {!isCompact && (
                      <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>Trước</Text>
                    )}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Bài tiếp theo"
                    disabled={safeIndex >= queue.length - 1}
                    onPress={() => switchSong(safeIndex + 1)}
                    style={[
                      styles.chromeBtn,
                      { backgroundColor: sp.chromeButtonBg },
                      safeIndex >= queue.length - 1 && styles.btnDisabled,
                    ]}
                  >
                    {!isCompact && (
                      <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>Sau</Text>
                    )}
                    <Ionicons name="chevron-forward" size={15} color={sp.chromeText} />
                  </Pressable>
                </>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chỉnh sửa bản nhạc"
                onPress={() => onEditScore(currentScore.id)}
                style={[styles.chromeBtn, { backgroundColor: sp.chromeButtonBg }]}
              >
                <Ionicons name="create-outline" size={15} color={sp.chromeText} />
                <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>Sửa</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Bottom Floating Dock + Inline Tray */}
        {controlsVisible && (
          <View style={styles.bottomAnchor} pointerEvents="box-none">
            {activeDrawer === 'tone' && (
              <View
                testID="performance-tone-drawer"
                style={[
                  styles.drawer,
                  { backgroundColor: sp.chromeBg, borderColor: sp.chromeBorder },
                ]}
              >
                <View style={styles.drawerHeader}>
                  <Text style={[styles.drawerTitle, { color: sp.chromeText }]}>
                    Đổi giọng & Capo Guitar
                  </Text>
                  <Pressable onPress={() => setActiveDrawer(null)} style={styles.drawerCloseBtn}>
                    <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng</Text>
                    <Ionicons name="chevron-down" size={15} color={sp.chromeMuted} />
                  </Pressable>
                </View>

                <View style={styles.toneRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSemitones(s => Math.max(-11, s - 1))}
                    style={[styles.pillBtn, { backgroundColor: sp.chromeButtonBg }]}
                  >
                    <Ionicons name="remove" size={14} color={sp.chromeText} />
                    <Text style={[styles.pillBtnText, { color: sp.chromeText }]}>½ cung</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    disabled={semitones === 0}
                    onPress={() => setSemitones(0)}
                    style={[
                      styles.pillBtn,
                      {
                        backgroundColor:
                          semitones === 0 ? sp.chromeButtonBg : sp.chromeButtonActiveBg,
                      },
                      semitones === 0 && styles.btnDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillBtnText,
                        {
                          color:
                            semitones === 0 ? sp.chromeText : sp.chromeButtonActiveText,
                        },
                      ]}
                    >
                      {semitones === 0
                        ? `Giọng gốc (${soundingKeyText})`
                        : `Về gốc · ${soundingKeyText}`}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSemitones(s => Math.min(11, s + 1))}
                    style={[styles.pillBtn, { backgroundColor: sp.chromeButtonBg }]}
                  >
                    <Ionicons name="add" size={14} color={sp.chromeText} />
                    <Text style={[styles.pillBtnText, { color: sp.chromeText }]}>½ cung</Text>
                  </Pressable>
                  <Pressable
                    testID="performance-pitch-pipe"
                    accessibilityRole="button"
                    accessibilityLabel="Bắt tông nhanh"
                    onPress={() => {
                      hapticLight();
                      const k = transformed.soundingKey;
                      const majorPc = ((k.fifths * 7) % 12 + 12) % 12;
                      const tonicPc = k.mode === 'minor' ? (majorPc + 9) % 12 : majorPc;
                      playPitchPipe(tonicPc, k.mode, displaySettings.playbackInstrument);
                    }}
                    style={[styles.pillBtn, { backgroundColor: sp.chromeButtonActiveBg }]}
                  >
                    <AppIcon name="volume" size={14} color={sp.chromeButtonActiveText} />
                    <Text style={[styles.pillBtnText, { color: sp.chromeButtonActiveText }]}>
                      Bắt tông
                    </Text>
                  </Pressable>
                </View>

                {semitones !== 0 && (
                  <View style={styles.saveToneRow}>
                    <Text style={[styles.helperText, { color: sp.chromeMuted }]}>
                      Đang đổi tạm thời ({semitones > 0 ? `+${semitones}` : semitones} nửa cung),
                      không sửa bản gốc.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleSaveTransposed}
                      style={[styles.pillBtn, { backgroundColor: sp.chromeButtonActiveBg }]}
                    >
                      <Ionicons name="checkmark" size={15} color={sp.chromeButtonActiveText} />
                      <Text
                        style={[styles.pillBtnText, { color: sp.chromeButtonActiveText }]}
                      >
                        Lưu giọng mới
                      </Text>
                    </Pressable>
                  </View>
                )}

                {savedNotice ? (
                  <Text style={[styles.noticeText, { color: sp.chord }]}>{savedNotice}</Text>
                ) : null}

                <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>
                  Capo cho Guitar (chỉ đổi hợp âm sang thế bấm tay trái)
                </Text>
                <View style={styles.chipWrap}>
                  {Array.from({ length: MAX_CAPO_FRET + 1 }, (_, fret) => {
                    const selected = capoFret === fret;
                    return (
                      <Pressable
                        key={fret}
                        accessibilityRole="button"
                        onPress={() => setCapoFret(fret)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? sp.chromeButtonActiveBg
                              : sp.chromeButtonBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? sp.chromeButtonActiveText : sp.chromeText,
                            },
                          ]}
                        >
                          {fret === 0 ? 'Không' : `Capo ${fret}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {capoSuggestions.length > 0 && (
                  <View style={styles.suggestRow}>
                    <Text style={[styles.helperText, { color: sp.chromeMuted }]}>
                      Gợi ý dễ bấm:
                    </Text>
                    {capoSuggestions.map(sug => (
                      <Pressable
                        key={sug.fret}
                        accessibilityRole="button"
                        onPress={() => setCapoFret(sug.fret)}
                        style={[
                          styles.suggestChip,
                          {
                            backgroundColor:
                              capoFret === sug.fret ? sp.chromeButtonActiveBg : sp.sectionBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color:
                                capoFret === sug.fret
                                  ? sp.chromeButtonActiveText
                                  : sp.sectionText,
                            },
                          ]}
                        >
                          {sug.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            )}

            {activeDrawer === 'display' && (
              <View
                testID="performance-display-drawer"
                style={[
                  styles.drawer,
                  { backgroundColor: sp.chromeBg, borderColor: sp.chromeBorder },
                ]}
              >
                <View style={styles.drawerHeader}>
                  <Text style={[styles.drawerTitle, { color: sp.chromeText }]}>
                    Hiển thị sân khấu
                  </Text>
                  <Pressable onPress={() => setActiveDrawer(null)} style={styles.drawerCloseBtn}>
                    <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng</Text>
                    <Ionicons name="chevron-down" size={15} color={sp.chromeMuted} />
                  </Pressable>
                </View>

                <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>Màu nền đọc nhạc</Text>
                <View style={styles.chipWrap}>
                  {STAGE_THEME_OPTIONS.map(themeOpt => {
                    const selected = prefs.stageTheme === themeOpt.id;
                    const tint = selected ? sp.chromeButtonActiveText : sp.chromeText;
                    return (
                      <Pressable
                        key={themeOpt.id}
                        accessibilityRole="button"
                        testID={`stage-theme-${themeOpt.id}`}
                        onPress={() => updatePrefs({ stageTheme: themeOpt.id })}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? sp.chromeButtonActiveBg
                              : sp.chromeButtonBg,
                          },
                        ]}
                      >
                        <Ionicons name={themeIconName(themeOpt.id)} size={14} color={tint} />
                        <Text style={[styles.chipText, { color: tint }]}>
                          {themeOpt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>
                  Cỡ khuông nhạc & vừa khung
                </Text>
                <View style={styles.chipWrap}>
                  {STAFF_SCALE_OPTIONS.map(opt => {
                    const selected = displaySettings.staffScale === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        accessibilityRole="button"
                        testID={`stage-scale-${opt.value}`}
                        onPress={() =>
                          onChangeDisplaySettings({ ...displaySettings, staffScale: opt.value })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? sp.chromeButtonActiveBg
                              : sp.chromeButtonBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? sp.chromeButtonActiveText : sp.chromeText,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}

                  <Pressable
                    accessibilityRole="button"
                    testID="stage-fit-width"
                    onPress={() =>
                      onChangeDisplaySettings({
                        ...displaySettings,
                        fitToWidth: !displaySettings.fitToWidth,
                      })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: displaySettings.fitToWidth
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name="scan-outline"
                      size={14}
                      color={
                        displaySettings.fitToWidth ? sp.chromeButtonActiveText : sp.chromeText
                      }
                    />
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: displaySettings.fitToWidth
                            ? sp.chromeButtonActiveText
                            : sp.chromeText,
                        },
                      ]}
                    >
                      Vừa màn hình
                    </Text>
                  </Pressable>
                </View>

                <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>Số ô trên một dòng</Text>
                <View style={styles.chipWrap}>
                  {MEASURES_PER_ROW_OPTIONS.map(opt => {
                    const selected = displaySettings.measuresPerRow === opt.value;
                    return (
                      <Pressable
                        key={String(opt.value)}
                        accessibilityRole="button"
                        onPress={() =>
                          onChangeDisplaySettings({ ...displaySettings, measuresPerRow: opt.value })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? sp.chromeButtonActiveBg
                              : sp.chromeButtonBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? sp.chromeButtonActiveText : sp.chromeText,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.chipWrap}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      onChangeDisplaySettings({
                        ...displaySettings,
                        showChords: !displaySettings.showChords,
                      })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: displaySettings.showChords
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                      },
                    ]}
                  >
                    {displaySettings.showChords && (
                      <Ionicons name="checkmark" size={14} color={sp.chromeButtonActiveText} />
                    )}
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: displaySettings.showChords
                            ? sp.chromeButtonActiveText
                            : sp.chromeText,
                        },
                      ]}
                    >
                      Hợp âm
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      onChangeDisplaySettings({
                        ...displaySettings,
                        showLyrics: !displaySettings.showLyrics,
                      })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: displaySettings.showLyrics
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                      },
                    ]}
                  >
                    {displaySettings.showLyrics && (
                      <Ionicons name="checkmark" size={14} color={sp.chromeButtonActiveText} />
                    )}
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: displaySettings.showLyrics
                            ? sp.chromeButtonActiveText
                            : sp.chromeText,
                        },
                      ]}
                    >
                      Lời bài hát
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => updatePrefs({ edgeTapPageTurn: !prefs.edgeTapPageTurn })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: prefs.edgeTapPageTurn
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name="hand-left-outline"
                      size={14}
                      color={
                        prefs.edgeTapPageTurn ? sp.chromeButtonActiveText : sp.chromeText
                      }
                    />
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: prefs.edgeTapPageTurn
                            ? sp.chromeButtonActiveText
                            : sp.chromeText,
                        },
                      ]}
                    >
                      Chạm mép lật trang
                    </Text>
                  </Pressable>
                </View>

                <Text style={[styles.helperText, { color: sp.chromeMuted }]}>
                  Màn hình luôn sáng khi trình diễn. Chạm giữa trang để ẩn/hiện thanh công cụ.
                </Text>
              </View>
            )}

            {activeDrawer === 'queue' && hasMultipleSongs && (
              <View
                testID="performance-queue-drawer"
                style={[
                  styles.drawer,
                  { backgroundColor: sp.chromeBg, borderColor: sp.chromeBorder },
                ]}
              >
                <View style={styles.drawerHeader}>
                  <Text style={[styles.drawerTitle, { color: sp.chromeText }]}>
                    {queueTitle || 'Danh sách bài'} ({queue.length} bài)
                  </Text>
                  <Pressable onPress={() => setActiveDrawer(null)} style={styles.drawerCloseBtn}>
                    <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng</Text>
                    <Ionicons name="chevron-down" size={15} color={sp.chromeMuted} />
                  </Pressable>
                </View>
                <ScrollView style={styles.queueScroll} contentContainerStyle={styles.queueList}>
                  {queue.map((item, idx) => {
                    const isCurrent = idx === safeIndex;
                    return (
                      <Pressable
                        key={`${item.id}-${idx}`}
                        accessibilityRole="button"
                        onPress={() => switchSong(idx)}
                        style={[
                          styles.queueRow,
                          {
                            backgroundColor: isCurrent
                              ? sp.chromeButtonActiveBg
                              : sp.chromeButtonBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.queueIndex,
                            {
                              color: isCurrent ? sp.chromeButtonActiveText : sp.chromeMuted,
                            },
                          ]}
                        >
                          {idx + 1}.
                        </Text>
                        <View style={styles.queueInfo}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.queueRowTitle,
                              { color: isCurrent ? sp.chromeButtonActiveText : sp.chromeText },
                            ]}
                          >
                            {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                          </Text>
                          <Text
                            style={[
                              styles.queueRowMeta,
                              {
                                color: isCurrent ? sp.chromeButtonActiveText : sp.chromeMuted,
                                opacity: isCurrent ? 0.85 : 1,
                              },
                            ]}
                          >
                            {keyLabel(item.key)} · {item.meter} · {item.measures.length} ô
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            <PlaybackSheet
              visible={activeDrawer === 'audio'}
              onClose={() => setActiveDrawer(null)}
              isPlaying={isPlaying}
              bpm={playbackBpm}
              instrument={displaySettings.playbackInstrument}
              arpeggio={displaySettings.playbackArpeggio}
              arpeggioPattern={displaySettings.playbackArpeggioPattern}
              melodyVolume={displaySettings.playbackMelodyVolume}
              chordVolume={displaySettings.playbackChordVolume}
              onChangeArpeggioPattern={playbackArpeggioPattern =>
                onChangeDisplaySettings({ ...displaySettings, playbackArpeggioPattern })
              }
              onChangeMelodyVolume={playbackMelodyVolume =>
                onChangeDisplaySettings({ ...displaySettings, playbackMelodyVolume })
              }
              onChangeChordVolume={playbackChordVolume =>
                onChangeDisplaySettings({ ...displaySettings, playbackChordVolume })
              }
              runMode={displaySettings.playbackRunMode}
              playMelody={displaySettings.playbackMelody}
              playChords={displaySettings.playbackChords}
              playMetronome={displaySettings.playbackMetronome}
              countIn={displaySettings.playbackCountIn}
              hasChords={hasChords}
              activeMeasureIndex={playingPosition?.measureIndex ?? 0}
              totalMeasures={currentScore.measures.length}
              loopRange={loopRange}
              onTogglePlay={handleTogglePlayback}
              onPlayFromStart={handlePlayFromStart}
              onChangeBpm={next => setPlaybackBpm(clampPlaybackBpm(next))}
              onChangeInstrument={next =>
                onChangeDisplaySettings({ ...displaySettings, playbackInstrument: next })
              }
              onToggleArpeggio={() =>
                onChangeDisplaySettings({
                  ...displaySettings,
                  playbackArpeggio: !displaySettings.playbackArpeggio,
                })
              }
              onChangeRunMode={playbackRunMode =>
                onChangeDisplaySettings({ ...displaySettings, playbackRunMode })
              }
              onToggleMelody={() =>
                onChangeDisplaySettings({
                  ...displaySettings,
                  playbackMelody: !displaySettings.playbackMelody,
                })
              }
              onToggleChords={() =>
                onChangeDisplaySettings({
                  ...displaySettings,
                  playbackChords: !displaySettings.playbackChords,
                })
              }
              onToggleMetronome={() =>
                onChangeDisplaySettings({
                  ...displaySettings,
                  playbackMetronome: !displaySettings.playbackMetronome,
                })
              }
              onToggleCountIn={() =>
                onChangeDisplaySettings({
                  ...displaySettings,
                  playbackCountIn: !displaySettings.playbackCountIn,
                })
              }
              onChangeLoopRange={setLoopRange}
            />

            {/* Main Compact Bottom Dock with Ionicons */}
            <View
              testID="performance-bottom-dock"
              style={[
                styles.bottomDock,
                { backgroundColor: sp.chromeBg, borderTopColor: sp.chromeBorder },
              ]}
            >
              {/* Auto-scroll cluster */}
              <View style={styles.scrollCluster}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={autoScrolling ? 'Tạm dừng tự cuộn' : 'Bắt đầu tự cuộn'}
                  testID="performance-autoscroll-toggle"
                  onPress={() => {
                    if (!autoScrolling && isPlaying) {
                      playbackRef.current?.stop(true);
                    }
                    setAutoScrolling(v => !v);
                  }}
                  style={[
                    styles.dockBtn,
                    {
                      backgroundColor: autoScrolling
                        ? sp.chromeButtonActiveBg
                        : sp.chromeButtonBg,
                    },
                  ]}
                >
                  <Ionicons
                    name={autoScrolling ? 'pause' : 'play'}
                    size={15}
                    color={autoScrolling ? sp.chromeButtonActiveText : sp.chromeText}
                  />
                  <Text
                    style={[
                      styles.dockBtnText,
                      {
                        color: autoScrolling ? sp.chromeButtonActiveText : sp.chromeText,
                      },
                    ]}
                  >
                    {autoScrolling ? 'Dừng' : 'Cuộn'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Giảm tốc độ cuộn"
                  disabled={prefs.scrollSpeed <= MIN_SCROLL_SPEED}
                  onPress={() => adjustScrollSpeed(-0.1)}
                  style={[
                    styles.speedStepBtn,
                    { backgroundColor: sp.chromeButtonBg },
                    prefs.scrollSpeed <= MIN_SCROLL_SPEED && styles.btnDisabled,
                  ]}
                >
                  <Ionicons name="remove" size={15} color={sp.chromeText} />
                </Pressable>

                <Text style={[styles.speedLabel, { color: sp.chromeMuted }]}>
                  {prefs.scrollSpeed.toFixed(1)}×
                </Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tăng tốc độ cuộn"
                  disabled={prefs.scrollSpeed >= MAX_SCROLL_SPEED}
                  onPress={() => adjustScrollSpeed(0.1)}
                  style={[
                    styles.speedStepBtn,
                    { backgroundColor: sp.chromeButtonBg },
                    prefs.scrollSpeed >= MAX_SCROLL_SPEED && styles.btnDisabled,
                  ]}
                >
                  <Ionicons name="add" size={15} color={sp.chromeText} />
                </Pressable>

                {showBackToTop && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Về đầu trang"
                    onPress={scrollToTop}
                    style={[styles.speedStepBtn, { backgroundColor: sp.chromeButtonBg }]}
                  >
                    <Ionicons name="arrow-up" size={15} color={sp.chromeText} />
                  </Pressable>
                )}
              </View>

              {/* Quick tool pills */}
              <View style={styles.toolCluster}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Nghe thử giai điệu và hợp âm"
                  testID="performance-audio-btn"
                  onPress={() => toggleDrawer('audio')}
                  style={[
                    styles.dockBtn,
                    {
                      backgroundColor:
                        activeDrawer === 'audio' || isPlaying
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                    },
                  ]}
                >
                  <Ionicons
                    name={isPlaying ? 'volume-high' : 'volume-medium-outline'}
                    size={15}
                    color={
                      activeDrawer === 'audio' || isPlaying
                        ? sp.chromeButtonActiveText
                        : sp.chromeText
                    }
                  />
                  {!isCompact && (
                    <Text
                      style={[
                        styles.dockBtnText,
                        {
                          color:
                            activeDrawer === 'audio' || isPlaying
                              ? sp.chromeButtonActiveText
                              : sp.chromeText,
                        },
                      ]}
                    >
                      {isPlaying ? 'Đang phát' : 'Nghe'}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đổi giọng và Capo"
                  testID="performance-tone-btn"
                  onPress={() => toggleDrawer('tone')}
                  style={[
                    styles.dockBtn,
                    {
                      backgroundColor: toneActive
                        ? sp.chromeButtonActiveBg
                        : sp.chromeButtonBg,
                    },
                  ]}
                >
                  <Ionicons
                    name="musical-notes-outline"
                    size={15}
                    color={toneActive ? sp.chromeButtonActiveText : sp.chromeText}
                  />
                  <Text
                    style={[
                      styles.dockBtnText,
                      { color: toneActive ? sp.chromeButtonActiveText : sp.chromeText },
                    ]}
                  >
                    {toneButtonLabel}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tùy chỉnh hiển thị sân khấu"
                  testID="performance-display-btn"
                  onPress={() => toggleDrawer('display')}
                  style={[
                    styles.dockBtn,
                    {
                      backgroundColor: displayActive
                        ? sp.chromeButtonActiveBg
                        : sp.chromeButtonBg,
                    },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={15}
                    color={displayActive ? sp.chromeButtonActiveText : sp.chromeText}
                  />
                  {(!isCompact || !hasMultipleSongs) && (
                    <Text
                      style={[
                        styles.dockBtnText,
                        { color: displayActive ? sp.chromeButtonActiveText : sp.chromeText },
                      ]}
                    >
                      Hiển thị
                    </Text>
                  )}
                </Pressable>

                {hasMultipleSongs && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Danh sách bài diễn"
                    testID="performance-queue-btn"
                    onPress={() => toggleDrawer('queue')}
                    style={[
                      styles.dockBtn,
                      {
                        backgroundColor: queueActive
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name="list-outline"
                      size={15}
                      color={queueActive ? sp.chromeButtonActiveText : sp.chromeText}
                    />
                    <Text
                      style={[
                        styles.dockBtnText,
                        { color: queueActive ? sp.chromeButtonActiveText : sp.chromeText },
                      ]}
                    >
                      {safeIndex + 1}/{queue.length}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  innerStage: {
    flex: 1,
    position: 'relative',
  },
  emptyRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 15,
    textAlign: 'center',
  },
  progressTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
    zIndex: 30,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
  },
  sheetTapSurface: {
    width: '100%',
    minHeight: 420,
    gap: 10,
  },
  masthead: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  queueBadge: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
  },
  songTitle: {
    fontFamily: fonts.display,
    fontSize: 23,
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaChip: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  metaPlain: {
    fontFamily: fonts.body,
    fontSize: 12,
  },
  edgeFlash: {
    position: 'absolute',
    top: '20%',
    bottom: '20%',
    width: 6,
    borderRadius: 4,
    opacity: 0.45,
    zIndex: 25,
  },
  edgeFlashLeft: {
    left: 4,
  },
  edgeFlashRight: {
    right: 4,
  },
  revealPill: {
    position: 'absolute',
    right: 12,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    opacity: 0.78,
    zIndex: 20,
  },
  revealPillText: {
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    zIndex: 20,
  },
  topCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  topTitle: {
    fontFamily: fonts.strong,
    fontSize: 14,
  },
  topSub: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chromeBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chromeBtnText: {
    fontFamily: fonts.strong,
    fontSize: 12.5,
  },
  btnDisabled: {
    opacity: 0.38,
  },
  bottomAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  drawer: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    maxWidth: 680,
    width: '95%',
    alignSelf: 'center',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drawerTitle: {
    fontFamily: fonts.strong,
    fontSize: 14,
  },
  drawerCloseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  drawerClose: {
    fontFamily: fonts.strong,
    fontSize: 12.5,
  },
  sectionCaption: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
    marginTop: 2,
  },
  toneRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  pillBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pillBtnText: {
    fontFamily: fonts.strong,
    fontSize: 12.5,
  },
  saveToneRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  helperText: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    lineHeight: 17,
    flexShrink: 1,
  },
  noticeText: {
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  chipText: {
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  suggestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  suggestChip: {
    minHeight: 30,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueScroll: {
    maxHeight: 220,
  },
  queueList: {
    gap: 6,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  queueIndex: {
    fontFamily: fonts.strong,
    fontSize: 13,
    width: 22,
  },
  queueInfo: {
    flex: 1,
    minWidth: 0,
  },
  queueRowTitle: {
    fontFamily: fonts.strong,
    fontSize: 13.5,
  },
  queueRowMeta: {
    fontFamily: fonts.body,
    fontSize: 11.5,
  },
  bottomDock: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  scrollCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  toolCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dockBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  dockBtnText: {
    fontFamily: fonts.strong,
    fontSize: 13,
  },
  speedStepBtn: {
    minWidth: TOUCH_MIN - 4,
    minHeight: TOUCH_MIN,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedLabel: {
    fontFamily: fonts.strong,
    fontSize: 12,
    minWidth: 28,
    textAlign: 'center',
  },
});
