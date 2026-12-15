import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Score,
  shortKeyLabel,
  suggestGuitarCapos,
} from '../score';
import {
  DisplaySettings,
  MEASURES_PER_ROW_OPTIONS,
  STAFF_SCALE_OPTIONS,
} from '../services/displaySettings';
import { useKeepScreenAwake } from '../services/keepAwake';
import {
  DEFAULT_PERFORMANCE_PREFS,
  loadPerformancePrefs,
  PerformancePrefs,
  savePerformancePrefs,
} from '../services/performanceStorage';
import { fonts, SHEET_THEMES, STAGE_THEME_OPTIONS } from '../theme';
import { ScoreSheet } from './ScoreSheet';

type DrawerKind = 'tone' | 'display' | 'queue' | null;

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
  const [scrollProgress, setScrollProgress] = useState(0);
  const [edgeFlash, setEdgeFlash] = useState<'left' | 'right' | null>(null);
  const [prefs, setPrefs] = useState<PerformancePrefs>(DEFAULT_PERFORMANCE_PREFS);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollYRef = useRef(0);
  const viewportHRef = useRef(windowHeight);
  const contentHRef = useRef(windowHeight);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadPerformancePrefs().then(setPrefs);
  }, []);

  useEffect(() => {
    return () => {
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

  const capoSuggestions = useMemo(() => {
    if (!transformed) return [];
    return suggestGuitarCapos(transformed.soundingKey);
  }, [transformed]);

  const detectedBpm = useMemo(
    () => parseTempoBpm(currentScore?.tempo),
    [currentScore?.tempo],
  );

  function updatePrefs(patch: Partial<PerformancePrefs>) {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      savePerformancePrefs(next).catch(() => {});
      return next;
    });
  }

  function switchSong(targetIndex: number) {
    const clamped = Math.max(0, Math.min(queue.length - 1, targetIndex));
    setCurrentIndex(clamped);
    setSemitones(0);
    setCapoFret(0);
    setSavedNotice('');
    setAutoScrolling(false);
    setActiveDrawer(null);
    scrollYRef.current = 0;
    setScrollProgress(0);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function triggerEdgeFlash(side: 'left' | 'right') {
    setEdgeFlash(side);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setEdgeFlash(null), 260);
  }

  function scrollToTop() {
    setAutoScrolling(false);
    scrollYRef.current = 0;
    setScrollProgress(0);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function stepPage(direction: -1 | 1) {
    setAutoScrolling(false);
    const maxScroll = Math.max(0, contentHRef.current - viewportHRef.current);
    const delta = Math.max(180, Math.round(viewportHRef.current * 0.85));
    const targetY = Math.max(0, Math.min(maxScroll, scrollYRef.current + direction * delta));
    scrollYRef.current = targetY;
    setScrollProgress(maxScroll > 0 ? targetY / maxScroll : 0);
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
    const y = event.nativeEvent.contentOffset.y;
    const vh = event.nativeEvent.layoutMeasurement.height;
    const ch = event.nativeEvent.contentSize.height;
    scrollYRef.current = y;
    viewportHRef.current = vh;
    contentHRef.current = ch;
    const maxScroll = Math.max(0, ch - vh);
    setScrollProgress(maxScroll > 0 ? Math.max(0, Math.min(1, y / maxScroll)) : 0);
  }

  // Smooth requestAnimationFrame auto-scroll loop
  useEffect(() => {
    if (!autoScrolling || !currentScore) return;
    let rafId: number | null = null;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (lastTs === 0) {
        lastTs = ts;
      }
      const dtSec = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const maxScroll = Math.max(0, contentHRef.current - viewportHRef.current);
      if (maxScroll <= 4 || scrollYRef.current >= maxScroll - 1) {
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

      const nextY = Math.min(maxScroll, scrollYRef.current + pxPerSec * dtSec);
      scrollYRef.current = nextY;
      setScrollProgress(nextY / maxScroll);
      scrollRef.current?.scrollTo({ y: nextY, animated: false });

      if (nextY >= maxScroll - 1) {
        setAutoScrolling(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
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
      ? `${shortKeyLabel(transformed.soundingKey)} · C${capoFret}`
      : semitones !== 0
        ? `${shortKeyLabel(transformed.soundingKey)} (${semitones > 0 ? `+${semitones}` : semitones})`
        : shortKeyLabel(transformed.soundingKey);

  const hasMultipleSongs = queue.length > 1;
  const topPad = controlsVisible ? (isCompact ? 58 : 62) : 10;
  const bottomPad = controlsVisible ? (activeDrawer ? 260 : 96) : 32;

  return (
    <SafeAreaView
      testID="performance-screen"
      style={[styles.root, { backgroundColor: sp.screenBg }]}
    >
      <View style={styles.innerStage}>
      <StatusBar barStyle={sp.statusBarStyle} />

      {/* Hairline reading progress bar along the top edge */}
      <View pointerEvents="none" style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(scrollProgress * 100)}%`,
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
            paddingHorizontal: isLandscape ? 20 : 10,
          },
        ]}
        onScroll={handleScroll}
        onScrollBeginDrag={() => {
          if (autoScrolling) setAutoScrolling(false);
        }}
        onLayout={e => {
          viewportHRef.current = e.nativeEvent.layout.height;
        }}
        onContentSizeChange={(_w, h) => {
          contentHRef.current = h;
        }}
        scrollEventThrottle={16}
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

          {/* Read-only elastic vector sheet */}
          <ScoreSheet
            score={transformed.displayScore}
            viewMode="system"
            activeMeasure={0}
            selectedEntry={null}
            displaySettings={displaySettings}
            sheetPalette={sp}
            readOnly
          />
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
          <Text style={[styles.revealPillText, { color: sp.chromeText }]}>
            {autoScrolling ? '❚❚ Đang cuộn' : 'Công cụ'}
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
            onPress={onClose}
            style={[styles.chromeBtn, { backgroundColor: sp.chromeButtonBg }]}
          >
            <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>‹ Thoát</Text>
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
                  <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>
                    {isCompact ? '‹' : '‹ Trước'}
                  </Text>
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
                  <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>
                    {isCompact ? '›' : 'Sau ›'}
                  </Text>
                </Pressable>
              </>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => onEditScore(currentScore.id)}
              style={[styles.chromeBtn, { backgroundColor: sp.chromeButtonBg }]}
            >
              <Text style={[styles.chromeBtnText, { color: sp.chromeText }]}>Sửa</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Bottom Floating Dock + Inline Tray */}
      {controlsVisible && (
        <View style={styles.bottomAnchor} pointerEvents="box-none">
          {/* Inline Drawer Panel (no Modal so gestures & rotation stay smooth) */}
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
                <Pressable onPress={() => setActiveDrawer(null)}>
                  <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng ▾</Text>
                </Pressable>
              </View>

              <View style={styles.toneRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSemitones(s => Math.max(-11, s - 1))}
                  style={[styles.pillBtn, { backgroundColor: sp.chromeButtonBg }]}
                >
                  <Text style={[styles.pillBtnText, { color: sp.chromeText }]}>−½ Tone</Text>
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
                  <Text style={[styles.pillBtnText, { color: sp.chromeText }]}>+½ Tone</Text>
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
                <Pressable onPress={() => setActiveDrawer(null)}>
                  <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng ▾</Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>Màu nền đọc nhạc</Text>
              <View style={styles.chipWrap}>
                {STAGE_THEME_OPTIONS.map(themeOpt => {
                  const selected = prefs.stageTheme === themeOpt.id;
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
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: selected ? sp.chromeButtonActiveText : sp.chromeText,
                          },
                        ]}
                      >
                        {themeOpt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.sectionCaption, { color: sp.chromeMuted }]}>Cỡ khuông nhạc</Text>
              <View style={styles.chipWrap}>
                {STAFF_SCALE_OPTIONS.map(opt => {
                  const selected = displaySettings.staffScale === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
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
                    {displaySettings.showChords ? '✓ Hợp âm' : 'Hợp âm'}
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
                    {displaySettings.showLyrics ? '✓ Lời bài hát' : 'Lời bài hát'}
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
                    {prefs.edgeTapPageTurn ? '✓ Chạm mép lật trang' : 'Chạm mép lật trang'}
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.helperText, { color: sp.chromeMuted }]}>
                Màn hình luôn được giữ sáng khi mở chế độ Trình diễn. Chạm vào giữa trang để ẩn
                hoặc hiện thanh công cụ.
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
                <Pressable onPress={() => setActiveDrawer(null)}>
                  <Text style={[styles.drawerClose, { color: sp.chromeMuted }]}>Đóng ▾</Text>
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

          {/* Main Compact Bottom Dock */}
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
                testID="performance-autoscroll-toggle"
                onPress={() => setAutoScrolling(v => !v)}
                style={[
                  styles.dockBtn,
                  {
                    backgroundColor: autoScrolling
                      ? sp.chromeButtonActiveBg
                      : sp.chromeButtonBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dockBtnText,
                    {
                      color: autoScrolling ? sp.chromeButtonActiveText : sp.chromeText,
                    },
                  ]}
                >
                  {autoScrolling ? '❚❚ Dừng' : '▶ Tự cuộn'}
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
                <Text style={[styles.dockBtnText, { color: sp.chromeText }]}>−</Text>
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
                <Text style={[styles.dockBtnText, { color: sp.chromeText }]}>+</Text>
              </Pressable>

              {scrollProgress > 0.04 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Về đầu trang"
                  onPress={scrollToTop}
                  style={[styles.speedStepBtn, { backgroundColor: sp.chromeButtonBg }]}
                >
                  <Text style={[styles.dockBtnText, { color: sp.chromeText }]}>↺</Text>
                </Pressable>
              )}
            </View>

            {/* Quick tool pills */}
            <View style={styles.toolCluster}>
              <Pressable
                accessibilityRole="button"
                testID="performance-tone-btn"
                onPress={() => toggleDrawer('tone')}
                style={[
                  styles.dockBtn,
                  {
                    backgroundColor:
                      activeDrawer === 'tone' || semitones !== 0 || capoFret > 0
                        ? sp.chromeButtonActiveBg
                        : sp.chromeButtonBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dockBtnText,
                    {
                      color:
                        activeDrawer === 'tone' || semitones !== 0 || capoFret > 0
                          ? sp.chromeButtonActiveText
                          : sp.chromeText,
                    },
                  ]}
                >
                  {toneButtonLabel}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                testID="performance-display-btn"
                onPress={() => toggleDrawer('display')}
                style={[
                  styles.dockBtn,
                  {
                    backgroundColor:
                      activeDrawer === 'display'
                        ? sp.chromeButtonActiveBg
                        : sp.chromeButtonBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dockBtnText,
                    {
                      color:
                        activeDrawer === 'display'
                          ? sp.chromeButtonActiveText
                          : sp.chromeText,
                    },
                  ]}
                >
                  Hiển thị
                </Text>
              </Pressable>

              {hasMultipleSongs && (
                <Pressable
                  accessibilityRole="button"
                  testID="performance-queue-btn"
                  onPress={() => toggleDrawer('queue')}
                  style={[
                    styles.dockBtn,
                    {
                      backgroundColor:
                        activeDrawer === 'queue'
                          ? sp.chromeButtonActiveBg
                          : sp.chromeButtonBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dockBtnText,
                      {
                        color:
                          activeDrawer === 'queue'
                            ? sp.chromeButtonActiveText
                            : sp.chromeText,
                      },
                    ]}
                  >
                    Bài ({safeIndex + 1}/{queue.length})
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
    gap: 12,
  },
  masthead: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  queueBadge: {
    fontFamily: fonts.strong,
    fontSize: 11.5,
  },
  songTitle: {
    fontFamily: fonts.display,
    fontSize: 25,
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
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  metaPlain: {
    fontFamily: fonts.body,
    fontSize: 12.5,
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
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    opacity: 0.72,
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
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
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
  drawerClose: {
    fontFamily: fonts.strong,
    fontSize: 12.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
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
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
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
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 8,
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
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockBtnText: {
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  speedStepBtn: {
    minWidth: 30,
    minHeight: 34,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedLabel: {
    fontFamily: fonts.strong,
    fontSize: 12,
    minWidth: 30,
    textAlign: 'center',
  },
});
