import AsyncStorage from '@react-native-async-storage/async-storage';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { Lora_500Medium } from '@expo-google-fonts/lora/500Medium';
import { useFonts } from 'expo-font';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BrandLogo } from './components/BrandLogo';
import { Button } from './components/Button';
import { ChordPanel } from './components/ChordPanel';
import { ExportModal } from './components/ExportModal';
import { FixedFunctionBar, InspectorTab } from './components/FixedFunctionBar';
import { LyricsPanel } from './components/LyricsPanel';
import { NoteInspector } from './components/NoteInspector';
import { PerformanceScreen } from './components/PerformanceScreen';
import { PlaybackBar } from './components/PlaybackBar';
import { RunningNotesHandle, RunningNotesView } from './components/RunningNotesView';
import { ScanScreen } from './components/ScanScreen';
import { ScoreSheet, SheetViewMode } from './components/ScoreSheet';
import { SetlistManager } from './components/SetlistManager';
import { SettingsModal } from './components/SettingsModal';
import { SymbolPanel } from './components/SymbolPanel';
import { TransposeBar } from './components/TransposeBar';
import {
  Accidental,
  applySuggestedChords,
  BaseDuration,
  canDotDuration,
  createScore,
  duplicateScore,
  effectiveKeyAtMeasure,
  Entry,
  fitsMeasure,
  keyLabel,
  Meter,
  METERS,
  parseTempoBpm,
  Pitch,
  PlaybackCursor,
  PlaybackFrame,
  PlaybackInstrument,
  PlaybackLoopRange,
  readScores,
  Score,
  scoreHasAnyChords,
} from './score';
import { auditionPitch } from './services/audioEngine';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
  loadDisplaySettings,
  resolveMeasuresPerRow,
  saveDisplaySettings,
} from './services/displaySettings';
import {
  loadSetlists,
  resolveSetlistScores,
  saveSetlists,
  Setlist,
} from './services/performanceStorage';
import {
  ActiveChordState,
  clampPlaybackBpm,
  CountInState,
  PlaybackController,
} from './services/playbackController';
import { styles } from './styles';
import { palette } from './theme';

const STORAGE_KEY = 'hymnsheet:scores:v1';

type PerformanceSession = {
  scoreIds: string[];
  initialIndex: number;
  title?: string;
};

export default function App() {
  return (
    <SafeAreaProvider>
      <Workspace />
    </SafeAreaProvider>
  );
}

function Workspace() {
  const { width } = useWindowDimensions();
  const compactHeader = width < 520;

  const [fontReady, fontError] = useFonts({
    Bravura: require('../assets/Bravura.otf'),
    Leland: require('../assets/Leland.otf'),
    Petaluma: require('../assets/Petaluma.otf'),
    ionicons: require('../assets/Ionicons.ttf'),
    BeVietnamRegular: BeVietnamPro_400Regular,
    BeVietnamSemiBold: BeVietnamPro_600SemiBold,
    LoraMedium: Lora_500Medium,
  });

  const [scores, setScores] = useState<Score[] | null>(null);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const [writeAttempt, setWriteAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState('Đã lưu');
  const writeQueue = useRef(Promise.resolve());
  const loadedScores = useRef<Score[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(DEFAULT_DISPLAY_SETTINGS);
  const [scanOpen, setScanOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<Score | null>(null);
  const [performanceSession, setPerformanceSession] = useState<PerformanceSession | null>(null);

  const score = scores?.find(item => item.id === activeId);

  useEffect(() => {
    loadDisplaySettings().then(setDisplaySettings);
    loadSetlists().then(setSetlists);
  }, []);

  function handleChangeSetlists(next: Setlist[]) {
    setSetlists(next);
    saveSetlists(next).catch(() => {});
  }

  function handleChangeDisplaySettings(next: DisplaySettings) {
    setDisplaySettings(next);
    saveDisplaySettings(next).catch(() => {});
  }

  useEffect(() => {
    let active = true;
    setLoadError(false);
    AsyncStorage.getItem(STORAGE_KEY)
      .then(readScores)
      .then(result => {
        if (active) {
          loadedScores.current = result;
          setScores(result);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [readAttempt]);

  useEffect(() => {
    if (!scores || scores === loadedScores.current) return;
    let active = true;
    setSaveStatus('Đang lưu…');
    const data = JSON.stringify(scores);
    writeQueue.current = writeQueue.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, data))
      .then(
        () => {
          if (active) setSaveStatus('Đã lưu');
        },
        () => {
          if (active) setSaveStatus('Lưu thất bại');
        },
      );
    return () => {
      active = false;
    };
  }, [scores, writeAttempt]);

  function addScore() {
    const next = createScore();
    setScores(previous => [next, ...(previous ?? [])]);
    setActiveId(next.id);
  }

  function importNewScore(imported: Score) {
    setScores(previous => [imported, ...(previous ?? [])]);
    setActiveId(imported.id);
  }

  function appendScannedMeasures(imported: Score) {
    if (!score) {
      importNewScore(imported);
      return;
    }
    const nextScore: Score = {
      ...score,
      verseCount: Math.max(score.verseCount, imported.verseCount),
      measures: [...score.measures, ...imported.measures],
      updatedAt: Date.now(),
    };
    updateScore(nextScore);
  }

  function updateScore(next: Score) {
    setScores(previous => previous?.map(item => (item.id === next.id ? next : item)) ?? null);
  }

  function cloneScore(target: Score) {
    const copy = duplicateScore(target);
    setScores(previous => [copy, ...(previous ?? [])]);
  }

  function deleteScore(id: string) {
    setScores(previous => previous?.filter(item => item.id !== id) ?? null);
    if (activeId === id) setActiveId(null);
  }

  function openPerformanceForScore(targetId: string) {
    if (!scores || scores.length === 0) return;
    const ids = scores.map(item => item.id);
    const idx = Math.max(0, ids.indexOf(targetId));
    setPerformanceSession({
      scoreIds: ids,
      initialIndex: idx,
      title: 'Thư viện',
    });
  }

  function openPerformanceForSetlist(setlist: Setlist) {
    if (!scores) return;
    const resolved = resolveSetlistScores(scores, setlist.scoreIds);
    if (resolved.length === 0) return;
    setPerformanceSession({
      scoreIds: resolved.map(item => item.id),
      initialIndex: 0,
      title: setlist.name,
    });
  }

  if (performanceSession && scores) {
    const queue = resolveSetlistScores(scores, performanceSession.scoreIds);
    return (
      <PerformanceScreen
        queue={queue}
        initialIndex={performanceSession.initialIndex}
        queueTitle={performanceSession.title}
        displaySettings={displaySettings}
        onChangeDisplaySettings={handleChangeDisplaySettings}
        onSaveTransposedScore={updateScore}
        onEditScore={scoreId => {
          setActiveId(scoreId);
          setPerformanceSession(null);
        }}
        onClose={() => setPerformanceSession(null)}
      />
    );
  }

  if (scanOpen) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.workspace}>
          <ScanScreen
            canAppendToActive={Boolean(score)}
            displaySettings={displaySettings}
            onCreateNew={importNewScore}
            onAppendMeasures={appendScannedMeasures}
            onClose={() => setScanOpen(false)}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.workspace}>
        {/* Fixed Top Navigation Header */}
        <View style={styles.fixedHeader} testID="fixed-header">
          <View style={styles.headerInner}>
            <View style={styles.identity}>
              {score ? (
                <Button
                  label="‹ Thư viện"
                  tone="ghost"
                  compact
                  onPress={() => setActiveId(null)}
                />
              ) : (
                <>
                  <BrandLogo size={36} variant="dark" animateOnMount />
                  <Text style={styles.brand}>HymnSheet</Text>
                </>
              )}

              {score && !compactHeader && (
                <>
                  <BrandLogo size={34} variant="dark" />
                  <Text style={styles.brand}>HymnSheet</Text>
                </>
              )}

              {scores && (score || saveStatus === 'Lưu thất bại') && (
                <View style={styles.savePill}>
                  <View
                    style={[
                      styles.statusDot,
                      saveStatus === 'Đang lưu…' && styles.statusPending,
                      saveStatus === 'Lưu thất bại' && styles.statusError,
                    ]}
                  />
                  {(!compactHeader || saveStatus !== 'Đã lưu') && (
                    <Text accessibilityLiveRegion="polite" style={styles.savePillText}>
                      {saveStatus}
                    </Text>
                  )}
                  {saveStatus === 'Lưu thất bại' && (
                    <Button
                      label="Thử lại"
                      compact
                      onPress={() => setWriteAttempt(attempt => attempt + 1)}
                    />
                  )}
                </View>
              )}
            </View>

            <View style={styles.headerActions}>
              {score && (
                <Button
                  label="Trình diễn"
                  tone="primary"
                  compact
                  onPress={() => openPerformanceForScore(score.id)}
                />
              )}
              {score && (
                <Button
                  label="Xuất"
                  compact
                  onPress={() => setExportTarget(score)}
                />
              )}
              {(!score || !compactHeader) && (
                <Button
                  label={compactHeader ? 'Quét' : 'Quét bản nhạc'}
                  compact
                  onPress={() => setScanOpen(true)}
                />
              )}
              <Button
                label="Cài đặt"
                tone="ghost"
                compact
                onPress={() => setSettingsOpen(true)}
              />
            </View>
          </View>
        </View>

        {/* Main Content Area */}
        {fontError || loadError ? (
          <View style={styles.centerState}>
            <View style={styles.card}>
              <Text style={styles.message}>
                {fontError
                  ? 'Không tải được phông ký hiệu âm nhạc.'
                  : 'Không đọc được thư viện trên thiết bị.'}
              </Text>
              {loadError && (
                <Button label="Thử đọc lại" onPress={() => setReadAttempt(attempt => attempt + 1)} />
              )}
            </View>
          </View>
        ) : !fontReady || scores === null ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={palette.accent} accessibilityLabel="Đang tải thư viện" />
          </View>
        ) : score ? (
          <Editor
            key={score.id}
            score={score}
            displaySettings={displaySettings}
            onChangeDisplaySettings={handleChangeDisplaySettings}
            onChange={updateScore}
            onOpenScan={() => setScanOpen(true)}
            onOpenDisplaySettings={() => setSettingsOpen(true)}
          />
        ) : (
          <ScrollView
            style={styles.mainScroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.page}>
              <Library
                scores={scores}
                setlists={setlists}
                onChangeSetlists={handleChangeSetlists}
                onAdd={addScore}
                onScan={() => setScanOpen(true)}
                onOpen={setActiveId}
                onPerformScore={openPerformanceForScore}
                onPerformSetlist={openPerformanceForSetlist}
                onExport={setExportTarget}
                onDuplicate={cloneScore}
                onDelete={deleteScore}
              />
            </View>
          </ScrollView>
        )}

        <SettingsModal
          visible={settingsOpen}
          displaySettings={displaySettings}
          onChangeDisplaySettings={handleChangeDisplaySettings}
          onClose={() => setSettingsOpen(false)}
        />

        <ExportModal
          visible={Boolean(exportTarget)}
          score={exportTarget}
          displaySettings={displaySettings}
          onClose={() => setExportTarget(null)}
        />
      </View>
    </SafeAreaView>
  );
}

function Library({
  scores,
  setlists,
  onChangeSetlists,
  onAdd,
  onScan,
  onOpen,
  onPerformScore,
  onPerformSetlist,
  onExport,
  onDuplicate,
  onDelete,
}: {
  scores: Score[];
  setlists: Setlist[];
  onChangeSetlists: (next: Setlist[]) => void;
  onAdd: () => void;
  onScan: () => void;
  onOpen: (id: string) => void;
  onPerformScore: (id: string) => void;
  onPerformSetlist: (setlist: Setlist) => void;
  onExport: (score: Score) => void;
  onDuplicate: (score: Score) => void;
  onDelete: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 760;

  return (
    <>
      <View style={[styles.hero, wide && styles.heroWide]}>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.heroArt, wide && styles.heroArtWide]}
        >
          <View style={styles.orbit} />
          <View style={styles.orbitInner} />
          {[0, 1, 2, 3, 4].map(line => (
            <View key={line} style={[styles.heroStaff, { top: 159 + 18 * line }]} />
          ))}
          <Text style={styles.heroClef}>{'\uE050'}</Text>
          <Text style={[styles.heroNote, { left: 175, top: 179 }]}>{'\uE1D5'}</Text>
          <Text style={[styles.heroNote, { left: 241, top: 156 }]}>{'\uE1D7'}</Text>
          <Text style={[styles.heroNote, { left: 309, top: 131 }]}>{'\uE1D5'}</Text>
          <Text style={[styles.heroNote, { left: 373, top: 119 }]}>{'\uE1D3'}</Text>
        </View>
        <View style={[styles.heroContent, wide && styles.heroContentWide]}>
          <Text accessibilityRole="header" style={[styles.title, wide && styles.titleWide]}>
            Soạn bản nhạc
          </Text>
          <Text style={styles.heroDescription}>
            Soạn bản nhạc thủ công, viết nhiều lời dưới khuông, gợi ý hợp âm phía trên, đổi giọng
            lên xuống, quét ảnh hay tệp .pdf và trình diễn toàn màn hình trên giá nhạc.
          </Text>
          <View style={styles.heroActions}>
            <Button label="+ Tạo bản nhạc" onPress={onAdd} tone="gold" />
            <Button label="Quét / Nhập bản nhạc" onPress={onScan} />
          </View>
        </View>
      </View>

      <SetlistManager
        scores={scores}
        setlists={setlists}
        onChangeSetlists={onChangeSetlists}
        onStartSetlist={onPerformSetlist}
      />

      <View style={styles.library}>
        <View style={styles.panelHeader}>
          <Text accessibilityRole="header" style={styles.libraryHeading}>
            Thư viện
          </Text>
          <Text style={styles.meta}>{scores.length} bản nhạc</Text>
        </View>
        {scores.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.meta}>
              Bản nhạc bạn tạo thủ công hoặc quét từ ảnh, tệp .pdf sẽ xuất hiện ở đây.
            </Text>
          </View>
        ) : (
          <View style={styles.libraryList}>
            {scores.map(item => (
              <View key={item.id} style={[styles.libraryItem, wide && styles.libraryItemWide]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpen(item.id)}
                  style={({ pressed }) => [styles.libraryMainPress, pressed && styles.pressed]}
                >
                  <View style={styles.libraryIcon}>
                    <Text accessible={false} style={styles.libraryIconText}>
                      {'\uE1D7'}
                    </Text>
                  </View>
                  <View style={styles.libraryText}>
                    <Text numberOfLines={2} style={styles.sectionTitle}>
                      {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                    </Text>
                    <Text style={styles.meta}>
                      {keyLabel(item.key)} · {item.meter} · {item.measures.length} ô · {item.verseCount} lời
                    </Text>
                  </View>
                </Pressable>
                <View style={styles.libraryItemActions}>
                  <Button
                    label="Trình diễn"
                    tone="primary"
                    compact
                    onPress={() => onPerformScore(item.id)}
                  />
                  <Button label="Xuất" tone="ghost" compact onPress={() => onExport(item)} />
                  <Button label="Nhân bản" tone="ghost" compact onPress={() => onDuplicate(item)} />
                  <Button label="Xóa" tone="ghost" danger compact onPress={() => onDelete(item.id)} />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    </>
  );
}

function Editor({
  score,
  displaySettings,
  onChangeDisplaySettings,
  onChange,
  onOpenScan,
  onOpenDisplaySettings,
}: {
  score: Score;
  displaySettings: DisplaySettings;
  onChangeDisplaySettings: (next: DisplaySettings) => void;
  onChange: (score: Score) => void;
  onOpenScan: () => void;
  onOpenDisplaySettings: () => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 920;
  const activeBarsPerRow = resolveMeasuresPerRow(displaySettings.measuresPerRow, width);

  const [viewMode, setViewMode] = useState<SheetViewMode>('system');
  const [activeTab, setActiveTab] = useState<InspectorTab>('notes');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [duration, setDuration] = useState<BaseDuration>(4);
  const [dotted, setDotted] = useState(false);
  const [accidental, setAccidental] = useState<Accidental>(0);
  const [measureIndex, setMeasureIndex] = useState(0);
  const [entryIndex, setEntryIndex] = useState<number | null>(null);
  const [activeVerse, setActiveVerse] = useState(0);
  const [message, setMessage] = useState('');

  // Playback state & 60fps controller
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingPosition, setPlayingPosition] = useState<PlaybackCursor | null>(null);
  const [activeChord, setActiveChord] = useState<ActiveChordState | null>(null);
  const [countInState, setCountInState] = useState<CountInState | null>(null);
  const [playbackBpm, setPlaybackBpm] = useState<number>(() => parseTempoBpm(score.tempo) ?? 84);
  const [loopRange, setLoopRange] = useState<PlaybackLoopRange | null>(null);

  const editorScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ribbonRef = useRef<RunningNotesHandle | null>(null);
  const playheadX = useRef(new Animated.Value(0)).current;
  const measurePositionsRef = useRef<Record<number, { positions: number[]; width: number }>>({});
  const sheetOffsetYRef = useRef(0);
  const measureRowYRef = useRef<Record<number, number>>({});
  const lastScrolledRowYRef = useRef<number | null>(null);
  const playbackRef = useRef<PlaybackController | null>(null);

  const hasChords = scoreHasAnyChords(score);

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
    setPlaybackBpm(parseTempoBpm(score.tempo) ?? 84);
  }, [score.tempo]);

  // Clamp loop range if measures are deleted
  useEffect(() => {
    setLoopRange(prev => {
      if (!prev) return null;
      const maxIdx = Math.max(0, score.measures.length - 1);
      if (prev.startMeasure > maxIdx && prev.endMeasure > maxIdx) return null;
      const s = Math.min(prev.startMeasure, maxIdx);
      const e = Math.min(prev.endMeasure, maxIdx);
      return s === prev.startMeasure && e === prev.endMeasure ? prev : { startMeasure: s, endMeasure: Math.max(s, e) };
    });
  }, [score.measures.length]);

  useEffect(() => {
    playbackRef.current?.updateScore(score);
  }, [score]);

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

  // Gently auto-scroll to keep the currently playing system row in view (Page mode)
  useEffect(() => {
    if (!isPlaying || !playingPosition || viewMode === 'focus' || displaySettings.playbackRunMode === 'ribbon') {
      return;
    }
    const rowY = measureRowYRef.current[playingPosition.measureIndex];
    if (rowY === undefined) return;
    if (lastScrolledRowYRef.current !== null && Math.abs(rowY - lastScrolledRowYRef.current) < 4) {
      return;
    }
    lastScrolledRowYRef.current = rowY;
    editorScrollRef.current?.scrollTo({
      y: Math.max(0, sheetOffsetYRef.current + rowY - 56),
      animated: true,
    });
  }, [isPlaying, playingPosition, viewMode, displaySettings.playbackRunMode]);

  // Stop audio cleanly on unmount or when app moves to background
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') {
        playbackRef.current?.stop(true);
      }
    });
    return () => {
      sub.remove();
      playbackRef.current?.stop(false);
    };
  }, []);

  const safeMeasureIndex = Math.min(measureIndex, score.measures.length - 1);
  const activeMeasure = score.measures[safeMeasureIndex];
  const activeEntries = activeMeasure?.entries ?? [];
  const selected = entryIndex === null ? undefined : activeEntries[entryIndex];

  function handleTogglePlayback() {
    const ctrl = playbackRef.current;
    if (!ctrl) return;
    if (isPlaying) {
      ctrl.stop(true);
      return;
    }
    ctrl.start({
      score,
      bpm: playbackBpm,
      instrument: displaySettings.playbackInstrument,
      accompanimentStyle: displaySettings.playbackArpeggio ? 'arpeggio' : 'block',
      playMelody: displaySettings.playbackMelody,
      playChords: displaySettings.playbackChords,
      playMetronome: displaySettings.playbackMetronome,
      countIn: displaySettings.playbackCountIn,
      startMeasureIndex: safeMeasureIndex,
      loopRange,
    });
  }

  function handlePlayFromStart() {
    const ctrl = playbackRef.current;
    if (!ctrl) return;
    ctrl.start({
      score,
      bpm: playbackBpm,
      instrument: displaySettings.playbackInstrument,
      accompanimentStyle: displaySettings.playbackArpeggio ? 'arpeggio' : 'block',
      playMelody: displaySettings.playbackMelody,
      playChords: displaySettings.playbackChords,
      playMetronome: displaySettings.playbackMetronome,
      countIn: displaySettings.playbackCountIn,
      startMeasureIndex: 0,
      loopRange,
    });
  }

  function handleQuickGenerateChords() {
    const res = applySuggestedChords(score, {
      style: displaySettings.chordStyle,
      density: displaySettings.chordDensity,
      overwriteExisting: false,
    });
    if (res.appliedCount > 0) {
      onChange(res.score);
      setMessage(`Đã tự tạo ${res.appliedCount} hợp âm đệm cho bản nhạc.`);
    } else {
      setMessage('Hãy nhập ít nhất vài nốt giai điệu để tự tạo hợp âm đệm.');
    }
  }

  function handleChangePlaybackInstrument(next: PlaybackInstrument) {
    onChangeDisplaySettings({ ...displaySettings, playbackInstrument: next });
  }

  function selectMeasure(index: number) {
    const clamped = Math.max(0, Math.min(score.measures.length - 1, index));
    setMeasureIndex(clamped);
    setEntryIndex(null);
    setMessage('');
    if (isPlaying) {
      playbackRef.current?.seekToMeasure(clamped);
    }
  }

  function storeMeasureEntries(targetMeasureIdx: number, entries: Entry[]): boolean {
    if (!fitsMeasure(entries, score.meter)) {
      setMessage(`Không đủ phách trong ô nhịp ${targetMeasureIdx + 1} (nhịp ${score.meter}).`);
      return false;
    }
    onChange({
      ...score,
      measures: score.measures.map((m, pos) =>
        pos === targetMeasureIdx ? { ...m, entries } : m,
      ),
      updatedAt: Date.now(),
    });
    setMessage('');
    return true;
  }

  function putEntryAtMeasure(targetMeasureIdx: number, pitch: Pitch | null) {
    const targetEntries = score.measures[targetMeasureIdx]?.entries ?? [];
    if (targetMeasureIdx === safeMeasureIndex && selected && entryIndex !== null) {
      const ok = storeMeasureEntries(
        targetMeasureIdx,
        targetEntries.map((entry, pos) =>
          pos === entryIndex
            ? {
                ...entry,
                pitch,
                tieToNext: pitch === null ? undefined : entry.tieToNext,
                lyrics: pitch === null ? undefined : entry.lyrics,
              }
            : entry,
        ),
      );
      if (ok && pitch && displaySettings.playbackTapAudition) {
        auditionPitch(pitch, displaySettings.playbackInstrument);
      }
      return;
    }

    const nextEntry: Entry = {
      pitch,
      duration,
      ...(dotted && canDotDuration(duration) ? { dotted: true } : {}),
    };
    const ok = storeMeasureEntries(targetMeasureIdx, [...targetEntries, nextEntry]);
    if (ok) {
      setMeasureIndex(targetMeasureIdx);
      setEntryIndex(null);
      if (pitch && displaySettings.playbackTapAudition) {
        auditionPitch(pitch, displaySettings.playbackInstrument);
      }
    }
  }

  function chooseDuration(value: BaseDuration) {
    const nextDotted = canDotDuration(value) ? dotted : false;
    if (entryIndex !== null && selected) {
      const updated = activeEntries.map((entry, idx) =>
        idx === entryIndex
          ? {
              ...entry,
              duration: value,
              dotted: canDotDuration(value) ? entry.dotted : undefined,
            }
          : entry,
      );
      if (!storeMeasureEntries(safeMeasureIndex, updated)) return;
    }
    setDuration(value);
    setDotted(nextDotted);
    setMessage('');
  }

  function toggleDotted() {
    if (entryIndex !== null && selected) {
      if (!canDotDuration(selected.duration)) return;
      const nextVal = !selected.dotted;
      const updated = activeEntries.map((entry, idx) =>
        idx === entryIndex ? { ...entry, dotted: nextVal ? true : undefined } : entry,
      );
      if (!storeMeasureEntries(safeMeasureIndex, updated)) return;
      setDotted(nextVal);
      return;
    }
    if (!canDotDuration(duration)) return;
    setDotted(v => !v);
    setMessage('');
  }

  function chooseAccidental(value: Accidental) {
    setAccidental(value);
    if (entryIndex !== null && selected?.pitch) {
      const nextPitch: Pitch = { ...selected.pitch, alter: value };
      const ok = storeMeasureEntries(
        safeMeasureIndex,
        activeEntries.map((entry, idx) =>
          idx === entryIndex && entry.pitch
            ? { ...entry, pitch: nextPitch }
            : entry,
        ),
      );
      if (ok && displaySettings.playbackTapAudition) {
        auditionPitch(nextPitch, displaySettings.playbackInstrument);
      }
    }
  }

  function toggleTie() {
    if (entryIndex === null || !selected?.pitch) return;
    storeMeasureEntries(
      safeMeasureIndex,
      activeEntries.map((entry, idx) =>
        idx === entryIndex ? { ...entry, tieToNext: !entry.tieToNext ? true : undefined } : entry,
      ),
    );
  }

  function selectPosition(targetMeasureIdx: number, targetEntryIdx: number) {
    const targetEntry = score.measures[targetMeasureIdx]?.entries[targetEntryIdx];
    setMeasureIndex(targetMeasureIdx);
    setEntryIndex(targetEntryIdx);
    if (targetEntry) {
      setDuration(targetEntry.duration);
      setDotted(Boolean(targetEntry.dotted));
      if (targetEntry.pitch) setAccidental(targetEntry.pitch.alter);
    }
    setMessage('');
  }

  function selectChordPosition(targetMeasureIdx: number, targetEntryIdx: number) {
    selectPosition(targetMeasureIdx, targetEntryIdx);
    setActiveTab('chords');
    if (!wide) setDrawerOpen(true);
  }

  function handleChangeTab(tab: InspectorTab) {
    setActiveTab(tab);
    if (!wide && (tab === 'lyrics' || tab === 'chords' || tab === 'symbols')) {
      setDrawerOpen(true);
    }
  }

  function deleteEntry() {
    if (entryIndex === null) return;
    storeMeasureEntries(
      safeMeasureIndex,
      activeEntries.filter((_, idx) => idx !== entryIndex),
    );
    setEntryIndex(null);
  }

  function changeMeter(meter: Meter) {
    const overflow = score.measures.findIndex(m => !fitsMeasure(m.entries, meter));
    if (overflow !== -1) {
      setMessage(`Ô nhịp ${overflow + 1} có quá nhiều phách cho nhịp ${meter}.`);
      return;
    }
    onChange({ ...score, meter, updatedAt: Date.now() });
    setMessage('');
  }

  function addMeasure() {
    onChange({
      ...score,
      measures: [...score.measures, { entries: [] }],
      updatedAt: Date.now(),
    });
    setMeasureIndex(score.measures.length);
    setEntryIndex(null);
    setMessage('');
  }

  function duplicateActiveMeasure() {
    const cloned = JSON.parse(JSON.stringify(activeMeasure));
    const nextMeasures = [...score.measures];
    nextMeasures.splice(safeMeasureIndex + 1, 0, cloned);
    onChange({ ...score, measures: nextMeasures, updatedAt: Date.now() });
    setMeasureIndex(safeMeasureIndex + 1);
    setEntryIndex(null);
    setMessage('');
  }

  function deleteActiveMeasure() {
    if (score.measures.length <= 1) return;
    const nextMeasures = score.measures.filter((_, idx) => idx !== safeMeasureIndex);
    onChange({ ...score, measures: nextMeasures, updatedAt: Date.now() });
    setMeasureIndex(Math.max(0, safeMeasureIndex - 1));
    setEntryIndex(null);
    setMessage('');
  }

  function changeSection(section: string) {
    const cleaned = section.trim();
    onChange({
      ...score,
      measures: score.measures.map((m, idx) =>
        idx === safeMeasureIndex ? { ...m, section: cleaned || undefined } : m,
      ),
      updatedAt: Date.now(),
    });
  }

  function togglePickup() {
    onChange({ ...score, pickup: !score.pickup, updatedAt: Date.now() });
  }

  const activeMeasureKey = effectiveKeyAtMeasure(score, safeMeasureIndex);

  const inspectorBody = (
    <>
      {activeTab === 'notes' && (
        <NoteInspector
          selected={selected}
          duration={duration}
          dotted={dotted}
          accidental={accidental}
          keySignature={activeMeasureKey}
          measureIndex={safeMeasureIndex}
          isPickup={Boolean(score.pickup)}
          sectionLabel={activeMeasure?.section ?? ''}
          onChooseDuration={chooseDuration}
          onToggleDotted={toggleDotted}
          onChooseAccidental={chooseAccidental}
          onPutPitch={pitch => putEntryAtMeasure(safeMeasureIndex, pitch)}
          onToggleTie={toggleTie}
          onDeleteEntry={deleteEntry}
          onDeselect={() => setEntryIndex(null)}
          onTogglePickup={togglePickup}
          onChangeSection={changeSection}
        />
      )}

      {activeTab === 'lyrics' && (
        <LyricsPanel
          score={score}
          measureIndex={safeMeasureIndex}
          entryIndex={entryIndex}
          activeVerse={activeVerse}
          onChangeActiveVerse={setActiveVerse}
          onSelectPosition={selectPosition}
          onChangeScore={onChange}
        />
      )}

      {activeTab === 'chords' && (
        <ChordPanel
          score={score}
          measureIndex={safeMeasureIndex}
          entryIndex={entryIndex}
          chordStyle={displaySettings.chordStyle}
          chordDensity={displaySettings.chordDensity}
          onChangeChordStyle={chordStyle =>
            onChangeDisplaySettings({ ...displaySettings, chordStyle })
          }
          onChangeChordDensity={chordDensity =>
            onChangeDisplaySettings({ ...displaySettings, chordDensity })
          }
          onChangeScore={onChange}
        />
      )}

      {activeTab === 'symbols' && (
        <SymbolPanel
          score={score}
          measureIndex={safeMeasureIndex}
          entryIndex={entryIndex}
          onChangeScore={onChange}
        />
      )}
    </>
  );

  const tabTitle =
    activeTab === 'notes'
      ? 'Chi tiết nốt nhạc & ô nhịp'
      : activeTab === 'lyrics'
        ? 'Viết lời bài hát'
        : activeTab === 'chords'
          ? 'Gợi ý & chọn hợp âm'
          : 'Ký hiệu nhạc lý & Lặp lại';

  return (
    <KeyboardAvoidingView
      style={styles.editorShell}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Scrollable Sheet Music Area */}
      <ScrollView
        ref={editorScrollRef}
        style={styles.mainScroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.editorScrollContent}
      >
        <View style={styles.page}>
          <View style={[styles.editorHeading, wide && styles.editorHeadingWide]}>
            <View style={styles.titleField}>
              <Text style={styles.label}>Tên bản nhạc</Text>
              <TextInput
                accessibilityLabel="Tên bản nhạc"
                maxLength={100}
                placeholder="Bản nhạc chưa đặt tên"
                placeholderTextColor={palette.muted}
                selectTextOnFocus
                value={score.title}
                onChangeText={title => onChange({ ...score, title, updatedAt: Date.now() })}
                style={[styles.titleInput, wide && styles.titleInputWide]}
              />
              <View style={styles.metaFieldsRow}>
                <View style={styles.metaField}>
                  <Text style={styles.label}>Tác giả (tùy chọn)</Text>
                  <TextInput
                    accessibilityLabel="Tác giả"
                    maxLength={80}
                    placeholder="VD: Lm. Kim Long"
                    placeholderTextColor={palette.muted}
                    value={score.composer ?? ''}
                    onChangeText={composer =>
                      onChange({
                        ...score,
                        composer: composer || undefined,
                        updatedAt: Date.now(),
                      })
                    }
                    style={styles.metaInput}
                  />
                </View>
                <View style={styles.metaField}>
                  <Text style={styles.label}>Nhịp độ (tùy chọn)</Text>
                  <TextInput
                    accessibilityLabel="Nhịp độ"
                    maxLength={40}
                    placeholder="VD: ♩ = 84 · Khoan thai"
                    placeholderTextColor={palette.muted}
                    value={score.tempo ?? ''}
                    onChangeText={tempo =>
                      onChange({
                        ...score,
                        tempo: tempo || undefined,
                        updatedAt: Date.now(),
                      })
                    }
                    style={styles.metaInput}
                  />
                </View>
              </View>
            </View>
            <View style={styles.settings}>
              <Text style={styles.label}>Nhịp</Text>
              {METERS.map(meter => (
                <Button
                  key={meter}
                  label={meter}
                  compact
                  selected={score.meter === meter}
                  onPress={() => changeMeter(meter)}
                />
              ))}
            </View>
          </View>

          <TransposeBar score={score} onChange={onChange} />

          <PlaybackBar
            isPlaying={isPlaying}
            bpm={playbackBpm}
            instrument={displaySettings.playbackInstrument}
            arpeggio={displaySettings.playbackArpeggio}
            onToggleArpeggio={() =>
              onChangeDisplaySettings({
                ...displaySettings,
                playbackArpeggio: !displaySettings.playbackArpeggio,
              })
            }
            runMode={displaySettings.playbackRunMode}
            playMelody={displaySettings.playbackMelody}
            playChords={displaySettings.playbackChords}
            playMetronome={displaySettings.playbackMetronome}
            countIn={displaySettings.playbackCountIn}
            hasChords={hasChords}
            tapAudition={displaySettings.playbackTapAudition}
            showTapAuditionToggle
            activeMeasureIndex={safeMeasureIndex}
            totalMeasures={score.measures.length}
            loopRange={loopRange}
            onTogglePlay={handleTogglePlayback}
            onPlayFromStart={handlePlayFromStart}
            onChangeBpm={next => setPlaybackBpm(clampPlaybackBpm(next))}
            onChangeInstrument={handleChangePlaybackInstrument}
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
            onToggleTapAudition={() =>
              onChangeDisplaySettings({
                ...displaySettings,
                playbackTapAudition: !displaySettings.playbackTapAudition,
              })
            }
            onChangeLoopRange={setLoopRange}
            onQuickGenerateChords={handleQuickGenerateChords}
          />

          <View
            style={[styles.editorColumns, wide && styles.editorColumnsWide]}
            onLayout={e => {
              sheetOffsetYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={[styles.scorePanel, wide && styles.scorePanelWide]}>
              <View style={styles.panelHeader}>
                <Text accessibilityRole="header" style={styles.editorSectionTitle}>
                  {displaySettings.playbackRunMode === 'ribbon' ? 'Băng chạy nốt' : 'Khuông nhạc'}
                </Text>
                <View style={styles.panelHeaderActions}>
                  <Button
                    label={
                      displaySettings.measuresPerRow === 'auto'
                        ? 'Hiển thị: Tự động'
                        : `Hiển thị: ${displaySettings.measuresPerRow} ô`
                    }
                    compact
                    onPress={onOpenDisplaySettings}
                  />
                  {displaySettings.playbackRunMode === 'page' && (
                    <Button
                      label={viewMode === 'system' ? 'Phóng to 1 ô' : 'Khuông nối tiếp'}
                      compact
                      selected={viewMode === 'focus'}
                      onPress={() => setViewMode(m => (m === 'system' ? 'focus' : 'system'))}
                    />
                  )}
                  <Button label="+ Quét nối trang" compact onPress={onOpenScan} />
                  <Button label="+ Ô nhịp" tone="primary" compact onPress={addMeasure} />
                </View>
              </View>

              {displaySettings.playbackRunMode === 'ribbon' ? (
                <RunningNotesView
                  ref={ribbonRef}
                  score={score}
                  isPlaying={isPlaying}
                  playMelody={displaySettings.playbackMelody}
                  playChords={displaySettings.playbackChords}
                  activeMeasure={safeMeasureIndex}
                  playingPosition={playingPosition}
                  activeChord={activeChord}
                  countIn={countInState}
                  loopRange={loopRange}
                  displaySettings={displaySettings}
                  onSelectMeasure={selectMeasure}
                  onQuickGenerateChords={handleQuickGenerateChords}
                />
              ) : (
                <>
                  {countInState && (
                    <View
                      testID="page-count-in-banner"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        backgroundColor: palette.accentSoft,
                        borderColor: palette.accent,
                        borderWidth: 1,
                        borderRadius: 10,
                        paddingVertical: 6,
                        paddingHorizontal: 12,
                      }}
                    >
                      <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 13 }}>
                        Đếm nhịp vào: {countInState.beat} / {countInState.total}
                      </Text>
                    </View>
                  )}
                  <ScoreSheet
                    score={score}
                    viewMode={viewMode}
                    activeMeasure={safeMeasureIndex}
                    selectedEntry={entryIndex}
                    playingPosition={playingPosition}
                    playingChord={activeChord}
                    playheadX={playheadX}
                    loopRange={loopRange}
                    activeVerse={activeTab === 'lyrics' ? activeVerse : undefined}
                    displaySettings={displaySettings}
                    onSelectMeasure={selectMeasure}
                    onSelectEntry={selectPosition}
                    onSelectChord={selectChordPosition}
                    onAddNote={(mIdx, pitch) => putEntryAtMeasure(mIdx, pitch)}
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

              {message ? (
                <View accessibilityLiveRegion="polite" style={styles.feedback}>
                  <Text style={styles.message}>{message}</Text>
                </View>
              ) : null}

              <View style={styles.measureStrip}>
                <View style={styles.panelHeader}>
                  <Text style={styles.label}>
                    Ô {safeMeasureIndex + 1}/{score.measures.length}
                  </Text>
                  <View style={styles.panelHeaderActions}>
                    <Button
                      label="‹ Trước"
                      compact
                      disabled={safeMeasureIndex === 0}
                      onPress={() => selectMeasure(safeMeasureIndex - 1)}
                    />
                    <Button
                      label="Sau ›"
                      compact
                      disabled={safeMeasureIndex >= score.measures.length - 1}
                      onPress={() => selectMeasure(safeMeasureIndex + 1)}
                    />
                    <Button label="Nhân bản ô" compact onPress={duplicateActiveMeasure} />
                    {score.measures.length > 1 && (
                      <Button label="Xóa ô" danger compact onPress={deleteActiveMeasure} />
                    )}
                  </View>
                </View>
                {score.measures.length > 1 && (
                  <View style={styles.measureTabs}>
                    {score.measures.map((m, idx) => (
                      <Button
                        key={idx}
                        label={m.section ? `${idx + 1}·${m.section}` : String(idx + 1)}
                        accessibilityLabel={`Chọn ô nhịp ${idx + 1}`}
                        selected={idx === safeMeasureIndex}
                        compact
                        onPress={() => selectMeasure(idx)}
                      />
                    ))}
                  </View>
                )}
              </View>
            </View>

            {/* Wide-screen side-by-side Inspector */}
            {wide && (
              <View style={[styles.card, styles.toolbarWide]}>
                <View style={styles.tabRow}>
                  {(
                    [
                      { id: 'notes' as InspectorTab, label: 'Nốt nhạc' },
                      { id: 'lyrics' as InspectorTab, label: 'Lời' },
                      { id: 'chords' as InspectorTab, label: 'Hợp âm' },
                      { id: 'symbols' as InspectorTab, label: 'Ký hiệu' },
                    ]
                  ).map(tab => (
                    <View key={tab.id} style={styles.tabItem}>
                      <Button
                        label={tab.label}
                        selected={activeTab === tab.id}
                        tone={activeTab === tab.id ? undefined : 'ghost'}
                        compact
                        onPress={() => setActiveTab(tab.id)}
                      />
                    </View>
                  ))}
                </View>
                {inspectorBody}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Mobile / Narrow-screen Docked Expandable Inspector Tray */}
      {!wide && drawerOpen && (
        <View style={styles.mobileTray} testID="mobile-inspector-tray">
          <View style={styles.mobileTrayHeader}>
            <Text style={styles.mobileTrayTitle}>{tabTitle}</Text>
            <Button
              label="Thu gọn ▾"
              tone="ghost"
              compact
              onPress={() => setDrawerOpen(false)}
            />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.mobileTrayScroll}
          >
            {inspectorBody}
          </ScrollView>
        </View>
      )}

      {/* Persistent Fixed Bottom Function Bar */}
      <FixedFunctionBar
        score={score}
        wide={wide}
        activeTab={activeTab}
        viewMode={viewMode}
        drawerOpen={drawerOpen}
        measureIndex={safeMeasureIndex}
        entryIndex={entryIndex}
        selected={selected}
        duration={duration}
        dotted={dotted}
        accidental={accidental}
        activeVerse={activeVerse}
        chordStyle={displaySettings.chordStyle}
        chordDensity={displaySettings.chordDensity}
        onChangeTab={handleChangeTab}
        onToggleDrawer={() => setDrawerOpen(v => !v)}
        onToggleViewMode={() => setViewMode(m => (m === 'system' ? 'focus' : 'system'))}
        onChooseDuration={chooseDuration}
        onToggleDotted={toggleDotted}
        onChooseAccidental={chooseAccidental}
        onPutRest={() => putEntryAtMeasure(safeMeasureIndex, null)}
        onToggleTie={toggleTie}
        onDeleteEntry={deleteEntry}
        onAddMeasure={addMeasure}
        onChangeActiveVerse={setActiveVerse}
        onSelectPosition={selectPosition}
        onChangeScore={onChange}
      />
    </KeyboardAvoidingView>
  );
}
