import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Accidental,
  applySuggestedChords,
  BaseDuration,
  canDotDuration,
  effectiveKeyAtMeasure,
  Entry,
  fitsMeasure,
  KEY_OPTIONS,
  keyLabel,
  Meter,
  METERS,
  parseTempoBpm,
  Pitch,
  PlaybackCursor,
  PlaybackFrame,
  PlaybackLoopRange,
  Score,
  scoreHasAnyChords,
  shiftScoreOctave,
  transposeScore,
  transposeScoreToKey,
} from '../score';
import { auditionPitch, keyTonicPc, playPitchPipe } from '../services/audioEngine';
import {
  MEASURES_PER_ROW_OPTIONS,
  resolveMeasuresPerRow,
  STAFF_SCALE_OPTIONS,
  volumeLevelToGain,
} from '../services/displaySettings';
import {
  ActiveChordState,
  clampPlaybackBpm,
  CountInState,
  PlaybackController,
} from '../services/playbackController';
import { useAppState } from '../state/AppStateContext';
import { ChordPanel } from '../components/ChordPanel';
import { CoachTipBanner } from '../components/CoachTipBanner';
import { EditorModeTab, EditorToolbar } from '../components/EditorToolbar';
import { LyricsPanel } from '../components/LyricsPanel';
import { NoteInspector } from '../components/NoteInspector';
import { MiniPlayerBar, PlaybackSheet } from '../components/PlaybackSheet';
import { RunningNotesHandle, RunningNotesView } from '../components/RunningNotesView';
import { ScoreSheet, SheetViewMode } from '../components/ScoreSheet';
import { SymbolPanel } from '../components/SymbolPanel';
import {
  ActionMenuItem,
  ActionMenuSheet,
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
  showNativeActionSheet,
  spacing,
  TOUCH_MIN,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

const METER_OPTIONS = METERS.map(m => ({ value: m, label: m }));

export function EditorScreen({
  scoreId,
  onGoBack,
}: {
  scoreId: string;
  onGoBack: () => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 920;
  const insets = useSafeAreaInsets();
  const { colors, editorSheetPalette } = useAppTheme();
  const {
    scores,
    displaySettings,
    setDisplaySettings,
    updateScore,
    openExport,
    openPerformanceForScore,
    openScan,
    showToast,
    dismissToast,
  } = useAppState();

  const score = scores?.find(s => s.id === scoreId);
  const activeBarsPerRow = resolveMeasuresPerRow(displaySettings.measuresPerRow, width);

  const [viewMode, setViewMode] = useState<SheetViewMode>('system');
  const [activeTab, setActiveTab] = useState<EditorModeTab>('notes');
  const [duration, setDuration] = useState<BaseDuration>(4);
  const [dotted, setDotted] = useState(false);
  const [accidental, setAccidental] = useState<Accidental>(0);
  const [measureIndex, setMeasureIndex] = useState(0);
  const [entryIndex, setEntryIndex] = useState<number | null>(null);
  const [activeVerse, setActiveVerse] = useState(0);
  const [message, setMessage] = useState('');
  const [undoStack, setUndoStack] = useState<Score[]>([]);
  const [redoStack, setRedoStack] = useState<Score[]>([]);

  // Sheets
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [songInfoOpen, setSongInfoOpen] = useState(false);
  const [measuresSheetOpen, setMeasuresSheetOpen] = useState(false);
  const [inspectorSheetOpen, setInspectorSheetOpen] = useState(false);
  const [playbackSheetOpen, setPlaybackSheetOpen] = useState(false);
  const [quickDisplayOpen, setQuickDisplayOpen] = useState(false);
  const [transposeWarning, setTransposeWarning] = useState<number>(0);

  // Playback state & 60fps controller
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingPosition, setPlayingPosition] = useState<PlaybackCursor | null>(null);
  const [activeChord, setActiveChord] = useState<ActiveChordState | null>(null);
  const [countInState, setCountInState] = useState<CountInState | null>(null);
  const [playbackBpm, setPlaybackBpm] = useState<number>(
    () => (score ? parseTempoBpm(score.tempo) ?? 84 : 84),
  );
  const [loopRange, setLoopRange] = useState<PlaybackLoopRange | null>(null);

  const editorScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ribbonRef = useRef<RunningNotesHandle | null>(null);
  const playheadX = useRef(new Animated.Value(0)).current;
  const measurePositionsRef = useRef<Record<number, { positions: number[]; width: number }>>({});
  const sheetOffsetYRef = useRef(0);
  const measureRowYRef = useRef<Record<number, number>>({});
  const lastScrolledRowYRef = useRef<number | null>(null);
  const playbackRef = useRef<PlaybackController | null>(null);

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
        const xEnd =
          idx + 1 < positions.length ? positions[idx + 1] : Math.max(xStart + 8, barW - 8);
        playheadX.setValue(xStart + (xEnd - xStart) * frame.entryProgress);
      },
    });
  }

  useEffect(() => {
    if (score) setPlaybackBpm(parseTempoBpm(score.tempo) ?? 84);
  }, [score?.tempo]);

  useEffect(() => {
    if (!score) return;
    setLoopRange(prev => {
      if (!prev) return null;
      const maxIdx = Math.max(0, score.measures.length - 1);
      if (prev.startMeasure > maxIdx && prev.endMeasure > maxIdx) return null;
      const s = Math.min(prev.startMeasure, maxIdx);
      const e = Math.min(prev.endMeasure, maxIdx);
      return s === prev.startMeasure && e === prev.endMeasure
        ? prev
        : { startMeasure: s, endMeasure: Math.max(s, e) };
    });
  }, [score?.measures.length]);

  useEffect(() => {
    if (score) playbackRef.current?.updateScore(score);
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

  useEffect(() => {
    if (
      !isPlaying ||
      !playingPosition ||
      viewMode === 'focus' ||
      displaySettings.playbackRunMode === 'ribbon'
    ) {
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

  // Stable ref-backed callbacks for ScoreSheet so toolbar taps never re-render 100+ SVG measures
  const sheetHandlersRef = useRef<{
    selectMeasure: (idx: number) => void;
    selectPosition: (mIdx: number, eIdx: number) => void;
    selectChord: (mIdx: number, eIdx: number) => void;
    putEntry: (mIdx: number, pitch: Pitch) => void;
  }>({
    selectMeasure: () => {},
    selectPosition: () => {},
    selectChord: () => {},
    putEntry: () => {},
  });

  const stableSelectMeasure = useCallback((idx: number) => {
    sheetHandlersRef.current.selectMeasure(idx);
  }, []);
  const stableSelectEntry = useCallback((mIdx: number, eIdx: number) => {
    sheetHandlersRef.current.selectPosition(mIdx, eIdx);
  }, []);
  const stableSelectChord = useCallback((mIdx: number, eIdx: number) => {
    sheetHandlersRef.current.selectChord(mIdx, eIdx);
  }, []);
  const stableAddNote = useCallback((mIdx: number, pitch: Pitch) => {
    sheetHandlersRef.current.putEntry(mIdx, pitch);
  }, []);
  const stableMeasureRowLayout = useCallback((mIndices: number[], y: number) => {
    for (const mIdx of mIndices) {
      measureRowYRef.current[mIdx] = y;
    }
  }, []);
  const stableMeasurePositionsLayout = useCallback(
    (mIdx: number, positions: number[], barWidth: number) => {
      measurePositionsRef.current[mIdx] = { positions, width: barWidth };
    },
    [],
  );

  if (!score) {
    return (
      <View style={[styles.missingRoot, { backgroundColor: colors.groupedBg }]}>
        <Text style={[styles.missingText, { color: colors.secondaryLabel }]}>
          Không tìm thấy bản nhạc này.
        </Text>
        <AppleButton label="Quay lại thư viện" onPress={onGoBack} />
      </View>
    );
  }

  const activeScore = score;

  function commitScore(next: Score) {
    setUndoStack(prev => [...prev.slice(-29), activeScore]);
    setRedoStack([]);
    updateScore(next);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    hapticLight();
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(u => u.slice(0, -1));
    setRedoStack(r => [...r.slice(-29), activeScore]);
    updateScore(prev);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    hapticLight();
    const next = redoStack[redoStack.length - 1];
    setRedoStack(r => r.slice(0, -1));
    setUndoStack(u => [...u.slice(-29), activeScore]);
    updateScore(next);
  }
  const hasChords = scoreHasAnyChords(activeScore);
  const safeMeasureIndex = Math.min(measureIndex, activeScore.measures.length - 1);
  const activeMeasure = activeScore.measures[safeMeasureIndex];
  const activeEntries = activeMeasure?.entries ?? [];
  const selected = entryIndex === null ? undefined : activeEntries[entryIndex];
  const activeMeasureKey = effectiveKeyAtMeasure(activeScore, safeMeasureIndex);

  function handleTogglePlayback() {
    const ctrl = playbackRef.current;
    if (!ctrl) return;
    if (isPlaying) {
      ctrl.stop(true);
      return;
    }
    ctrl.start({
      score: activeScore,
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
      startMeasureIndex: safeMeasureIndex,
      loopRange,
    });
  }

  function handlePlayFromStart() {
    const ctrl = playbackRef.current;
    if (!ctrl) return;
    ctrl.start({
      score: activeScore,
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

  function handleQuickGenerateChords() {
    const res = applySuggestedChords(activeScore, {
      style: displaySettings.chordStyle,
      density: displaySettings.chordDensity,
      overwriteExisting: false,
    });
    if (res.appliedCount > 0) {
      commitScore(res.score);
      showToast(`Đã tự tạo ${res.appliedCount} hợp âm đệm.`);
    } else {
      showToast('Hãy nhập vài nốt giai điệu trước khi tự tạo hợp âm.');
    }
  }

  function selectMeasure(index: number) {
    const clamped = Math.max(0, Math.min(activeScore.measures.length - 1, index));
    setMeasureIndex(clamped);
    setEntryIndex(null);
    setMessage('');
    if (isPlaying) {
      playbackRef.current?.seekToMeasure(clamped);
    }
  }

  function storeMeasureEntries(targetMeasureIdx: number, entries: Entry[]): boolean {
    if (!fitsMeasure(entries, activeScore.meter)) {
      setMessage(`Ô nhịp ${targetMeasureIdx + 1} không đủ phách (nhịp ${activeScore.meter}).`);
      return false;
    }
    commitScore({
      ...activeScore,
      measures: activeScore.measures.map((m, pos) =>
        pos === targetMeasureIdx ? { ...m, entries } : m,
      ),
      updatedAt: Date.now(),
    });
    setMessage('');
    return true;
  }

  function putEntryAtMeasure(targetMeasureIdx: number, pitch: Pitch | null) {
    const targetEntries = activeScore.measures[targetMeasureIdx]?.entries ?? [];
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
          idx === entryIndex && entry.pitch ? { ...entry, pitch: nextPitch } : entry,
        ),
      );
      if (ok && displaySettings.playbackTapAudition) {
        auditionPitch(nextPitch, displaySettings.playbackInstrument);
      }
    }
  }

  function cycleAccidental() {
    const current = selected?.pitch ? selected.pitch.alter : accidental;
    const next: Accidental = current === 0 ? 1 : current === 1 ? -1 : 0;
    chooseAccidental(next);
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
    const targetEntry = activeScore.measures[targetMeasureIdx]?.entries[targetEntryIdx];
    setMeasureIndex(targetMeasureIdx);
    setEntryIndex(targetEntryIdx);
    if (targetEntry) {
      setDuration(targetEntry.duration);
      setDotted(Boolean(targetEntry.dotted));
      if (targetEntry.pitch) setAccidental(targetEntry.pitch.alter);
    }
    setMessage('');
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
    const overflow = activeScore.measures.findIndex(m => !fitsMeasure(m.entries, meter));
    if (overflow !== -1) {
      setMessage(`Ô nhịp ${overflow + 1} có quá nhiều phách cho nhịp ${meter}.`);
      return;
    }
    commitScore({ ...activeScore, meter, updatedAt: Date.now() });
    setMessage('');
  }

  function addMeasure() {
    commitScore({
      ...activeScore,
      measures: [...activeScore.measures, { entries: [] }],
      updatedAt: Date.now(),
    });
    setMeasureIndex(activeScore.measures.length);
    setEntryIndex(null);
    setMessage('');
  }

  function duplicateActiveMeasure() {
    const cloned = JSON.parse(JSON.stringify(activeMeasure));
    const nextMeasures = [...activeScore.measures];
    nextMeasures.splice(safeMeasureIndex + 1, 0, cloned);
    commitScore({ ...activeScore, measures: nextMeasures, updatedAt: Date.now() });
    setMeasureIndex(safeMeasureIndex + 1);
    setEntryIndex(null);
    showToast(`Đã nhân bản ô nhịp ${safeMeasureIndex + 1}.`);
  }

  function deleteActiveMeasureWithUndo() {
    if (activeScore.measures.length <= 1) return;
    const removedIdx = safeMeasureIndex;
    const removedMeasure = activeScore.measures[removedIdx];
    const nextMeasures = activeScore.measures.filter((_, idx) => idx !== removedIdx);
    commitScore({ ...activeScore, measures: nextMeasures, updatedAt: Date.now() });
    setMeasureIndex(Math.max(0, removedIdx - 1));
    setEntryIndex(null);
    showToast(`Đã xóa ô nhịp ${removedIdx + 1}.`, 'Hoàn tác', () => {
      const restored = [...nextMeasures];
      restored.splice(Math.min(removedIdx, restored.length), 0, removedMeasure);
      updateScore({ ...activeScore, measures: restored, updatedAt: Date.now() });
      setMeasureIndex(removedIdx);
      dismissToast();
    });
  }

  function stepLyricNote(delta: -1 | 1) {
    const allNotes: { m: number; e: number }[] = [];
    activeScore.measures.forEach((m, mIdx) => {
      m.entries.forEach((e, eIdx) => {
        if (e.pitch) allNotes.push({ m: mIdx, e: eIdx });
      });
    });
    if (allNotes.length === 0) return;
    const curPos = allNotes.findIndex(n => n.m === safeMeasureIndex && n.e === entryIndex);
    const nextPos =
      curPos < 0
        ? delta > 0
          ? 0
          : allNotes.length - 1
        : Math.max(0, Math.min(allNotes.length - 1, curPos + delta));
    const target = allNotes[nextPos];
    selectPosition(target.m, target.e);
  }

  function quickApplyChord(symbol: string | undefined) {
    if (activeEntries.length === 0) {
      setMessage('Hãy thêm ít nhất một nốt trong ô nhịp để gắn hợp âm.');
      return;
    }
    const targetIdx = entryIndex !== null ? entryIndex : 0;
    storeMeasureEntries(
      safeMeasureIndex,
      activeEntries.map((entry, idx) =>
        idx === targetIdx ? { ...entry, chord: symbol } : entry,
      ),
    );
  }

  function quickToggleSymbol(kind: 'slur' | 'fermata' | 'accent' | 'staccato' | 'breath') {
    if (entryIndex === null || !selected) return;
    const updated = activeEntries.map((entry, idx) => {
      if (idx !== entryIndex) return entry;
      if (kind === 'slur')
        return { ...entry, slur: entry.slur === 'start' ? undefined : ('start' as const) };
      if (kind === 'fermata') return { ...entry, fermata: !entry.fermata ? true : undefined };
      if (kind === 'breath')
        return {
          ...entry,
          breathAfter: entry.breathAfter === 'breath' ? undefined : ('breath' as const),
        };
      if (kind === 'accent')
        return {
          ...entry,
          articulation: entry.articulation === 'accent' ? undefined : ('accent' as const),
        };
      return {
        ...entry,
        articulation: entry.articulation === 'staccato' ? undefined : ('staccato' as const),
      };
    });
    storeMeasureEntries(safeMeasureIndex, updated);
  }

  function handleTransposeStep(semitones: number) {
    const res = transposeScore(activeScore, semitones);
    commitScore(res.score);
    setTransposeWarning(res.outOfRangeLow + res.outOfRangeHigh);
  }

  function handleTransposeToKey(targetKey: Score['key']) {
    const res = transposeScoreToKey(activeScore, targetKey);
    commitScore(res.score);
    setTransposeWarning(res.outOfRangeLow + res.outOfRangeHigh);
  }

  const moreMenuItems: ActionMenuItem[] = [
    {
      id: 'perform',
      label: 'Trình diễn',
      subtitle: 'Chế độ đọc nhạc toàn màn hình',
      icon: 'stage',
      onPress: () => {
        playbackRef.current?.stop(false);
        openPerformanceForScore(activeScore.id);
      },
    },
    {
      id: 'info',
      label: 'Thông tin bài & Đổi giọng',
      subtitle: `${keyLabel(activeScore.key)} · Nhịp ${activeScore.meter}`,
      icon: 'tune',
      onPress: () => setSongInfoOpen(true),
    },
    {
      id: 'playback',
      label: 'Cài đặt nghe thử',
      subtitle: 'Nhạc cụ, rải âm, tốc độ, lặp đoạn',
      icon: 'sliders',
      onPress: () => setPlaybackSheetOpen(true),
    },
    {
      id: 'display',
      label: 'Hiển thị khuông nhạc',
      subtitle: viewMode === 'focus' ? 'Đang phóng to 1 ô' : 'Đang xem khuông nối tiếp',
      icon: 'display',
      onPress: () => setQuickDisplayOpen(true),
    },
    {
      id: 'add-measure',
      label: 'Thêm ô nhịp mới',
      icon: 'plus',
      onPress: addMeasure,
    },
    {
      id: 'scan-append',
      label: 'Quét nối thêm trang',
      icon: 'camera',
      onPress: () => openScan(activeScore.id),
    },
    {
      id: 'export',
      label: 'Xuất & In bản nhạc',
      subtitle: 'PDF, tệp nhạc (.xml), sao lưu (.json)',
      icon: 'share',
      onPress: () => openExport(activeScore),
    },
  ];

  function handleOpenMoreMenu() {
    hapticLight();
    if (!showNativeActionSheet(activeScore.title.trim() || 'Tùy chọn bản nhạc', moreMenuItems)) {
      setMoreMenuOpen(true);
    }
  }

  sheetHandlersRef.current = {
    selectMeasure,
    selectPosition,
    selectChord: (mIdx, eIdx) => {
      selectPosition(mIdx, eIdx);
      setActiveTab('chords');
      if (!wide) setInspectorSheetOpen(true);
    },
    putEntry: putEntryAtMeasure,
  };

  const inspectorBody =
    wide || inspectorSheetOpen ? (
      <>
        {activeTab === 'notes' && (
        <NoteInspector
          selected={selected}
          duration={duration}
          dotted={dotted}
          accidental={accidental}
          keySignature={activeMeasureKey}
          measureIndex={safeMeasureIndex}
          isPickup={Boolean(activeScore.pickup)}
          sectionLabel={activeMeasure?.section ?? ''}
          onChooseDuration={chooseDuration}
          onToggleDotted={toggleDotted}
          onChooseAccidental={chooseAccidental}
          onPutPitch={pitch => putEntryAtMeasure(safeMeasureIndex, pitch)}
          onToggleTie={toggleTie}
          onDeleteEntry={deleteEntry}
          onDeselect={() => setEntryIndex(null)}
          onTogglePickup={() =>
            updateScore({ ...activeScore, pickup: !activeScore.pickup, updatedAt: Date.now() })
          }
          onChangeSection={section => {
            const cleaned = section.trim();
            updateScore({
              ...activeScore,
              measures: activeScore.measures.map((m, idx) =>
                idx === safeMeasureIndex ? { ...m, section: cleaned || undefined } : m,
              ),
              updatedAt: Date.now(),
            });
          }}
        />
      )}

      {activeTab === 'lyrics' && (
        <LyricsPanel
          score={activeScore}
          measureIndex={safeMeasureIndex}
          entryIndex={entryIndex}
          activeVerse={activeVerse}
          onChangeActiveVerse={setActiveVerse}
          onSelectPosition={selectPosition}
          onChangeScore={commitScore}
        />
      )}

      {activeTab === 'chords' && (
        <ChordPanel
          score={activeScore}
          measureIndex={safeMeasureIndex}
          entryIndex={entryIndex}
          chordStyle={displaySettings.chordStyle}
          chordDensity={displaySettings.chordDensity}
          onChangeChordStyle={chordStyle =>
            setDisplaySettings({ ...displaySettings, chordStyle })
          }
          onChangeChordDensity={chordDensity =>
            setDisplaySettings({ ...displaySettings, chordDensity })
          }
          onChangeScore={commitScore}
        />
      )}

        {activeTab === 'symbols' && (
          <SymbolPanel
            score={activeScore}
            measureIndex={safeMeasureIndex}
            entryIndex={entryIndex}
            onChangeScore={commitScore}
          />
        )}
      </>
    ) : null;

  const inspectorTitle =
    activeTab === 'notes'
      ? 'Chi tiết nốt & ô nhịp'
      : activeTab === 'lyrics'
        ? 'Viết lời bài hát'
        : activeTab === 'chords'
          ? 'Hợp âm đệm'
          : 'Ký hiệu nhạc lý';

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Apple Navigation Bar */}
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
          testID="editor-back-button"
          onPress={() => {
            hapticLight();
            playbackRef.current?.stop(false);
            onGoBack();
          }}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Quay lại thư viện"
        >
          <AppIcon name="back" size={20} color={colors.tint} weight="semibold" />
          <Text
            style={[styles.backText, { color: colors.tint }]}
            maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
          >
            Thư viện
          </Text>
        </Pressable>

        <Pressable
          testID="editor-title-button"
          onPress={() => {
            hapticSelect();
            setSongInfoOpen(true);
          }}
          style={styles.titleCenter}
          accessibilityRole="button"
          accessibilityLabel="Sửa thông tin bài hát và đổi giọng"
        >
          <View style={styles.titleLine}>
            <Text
              style={[styles.songTitle, { color: colors.label }]}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
            >
              {activeScore.title.trim() || 'Bản nhạc chưa đặt tên'}
            </Text>
            <AppIcon name="chevronDown" size={13} color={colors.secondaryLabel} />
          </View>
          <Text
            style={[styles.songSub, { color: colors.secondaryLabel }]}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
          >
            {keyLabel(activeScore.key)} · Nhịp {activeScore.meter}
          </Text>
        </Pressable>

        <View style={styles.navRight}>
          <Pressable
            testID="editor-play-button"
            onPress={() => {
              hapticLight();
              handleTogglePlayback();
            }}
            hitSlop={4}
            style={({ pressed }) => [
              styles.navIconBtn,
              isPlaying && { backgroundColor: colors.tintSoft },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Dừng phát' : 'Nghe thử'}
          >
            <AppIcon
              name={isPlaying ? 'stop' : 'play'}
              size={19}
              color={colors.tint}
            />
          </Pressable>

          <Pressable
            testID="editor-more-button"
            onPress={handleOpenMoreMenu}
            hitSlop={4}
            style={({ pressed }) => [
              styles.navIconBtn,
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Tùy chọn bản nhạc"
          >
            <AppIcon name="more" size={22} color={colors.tint} />
          </Pressable>
        </View>
      </View>

      {/* Main Content Area: Full-screen Staff (+ optional side inspector on iPad) */}
      <View style={styles.bodyRow}>
        <View style={styles.canvasCol}>
          {countInState ? (
            <View style={[styles.statusBanner, { backgroundColor: colors.tintSoft }]}>
              <Text style={[styles.statusBannerText, { color: colors.tint }]}>
                Đếm nhịp: {countInState.beat}/{countInState.total}
              </Text>
            </View>
          ) : message ? (
            <View style={[styles.statusBanner, { backgroundColor: colors.warningSoft }]}>
              <Text style={[styles.statusBannerText, { color: colors.warning }]}>
                {message}
              </Text>
            </View>
          ) : null}

          <CoachTipBanner
            tipId="editor-basics"
            text="Chạm trực tiếp vào khuông để đặt nốt · Chạm tên bài phía trên để đổi giọng & bắt tông."
          />

          {displaySettings.playbackRunMode === 'ribbon' && isPlaying ? (
            <ScrollView
              ref={editorScrollRef}
              contentContainerStyle={styles.sheetScroll}
              showsVerticalScrollIndicator={false}
            >
              <RunningNotesView
                ref={ribbonRef}
                score={activeScore}
                isPlaying={isPlaying}
                playMelody={displaySettings.playbackMelody}
                playChords={displaySettings.playbackChords}
                activeMeasure={safeMeasureIndex}
                playingPosition={playingPosition}
                activeChord={activeChord}
                countIn={countInState}
                loopRange={loopRange}
                displaySettings={displaySettings}
                sheetPalette={editorSheetPalette}
                onSelectMeasure={selectMeasure}
                onQuickGenerateChords={handleQuickGenerateChords}
              />
            </ScrollView>
          ) : viewMode === 'system' ? (
            <ScoreSheet
              score={activeScore}
              viewMode={viewMode}
              activeMeasure={safeMeasureIndex}
              selectedEntry={entryIndex}
              playingPosition={isPlaying ? playingPosition : null}
              playingChord={isPlaying ? activeChord : null}
              playheadX={playheadX}
              loopRange={loopRange}
              activeVerse={activeVerse}
              displaySettings={displaySettings}
              sheetPalette={editorSheetPalette}
              fitToWidth={displaySettings.fitToWidth}
              virtualized
              contentContainerStyle={styles.sheetScroll}
              onSelectMeasure={stableSelectMeasure}
              onSelectEntry={stableSelectEntry}
              onSelectChord={stableSelectChord}
              onAddNote={stableAddNote}
              onMeasureRowLayout={stableMeasureRowLayout}
              onMeasurePositionsLayout={stableMeasurePositionsLayout}
            />
          ) : (
            <ScrollView
              ref={editorScrollRef}
              contentContainerStyle={styles.sheetScroll}
              showsVerticalScrollIndicator={false}
            >
              <ScoreSheet
                score={activeScore}
                viewMode={viewMode}
                activeMeasure={safeMeasureIndex}
                selectedEntry={entryIndex}
                playingPosition={isPlaying ? playingPosition : null}
                playingChord={isPlaying ? activeChord : null}
                playheadX={playheadX}
                loopRange={loopRange}
                activeVerse={activeVerse}
                displaySettings={displaySettings}
                sheetPalette={editorSheetPalette}
                fitToWidth={displaySettings.fitToWidth}
                onSelectMeasure={stableSelectMeasure}
                onSelectEntry={stableSelectEntry}
                onSelectChord={stableSelectChord}
                onAddNote={stableAddNote}
                onMeasureRowLayout={stableMeasureRowLayout}
                onMeasurePositionsLayout={stableMeasurePositionsLayout}
              />
            </ScrollView>
          )}

          {/* Compact floating Undo/Redo pill (bottom-left, only shown when history exists) */}
          {(undoStack.length > 0 || redoStack.length > 0) ? (
            <View
              style={[
                styles.undoPill,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Pressable
                testID="editor-undo-button"
                disabled={undoStack.length === 0}
                onPress={handleUndo}
                hitSlop={6}
                style={[styles.undoBtn, undoStack.length === 0 && { opacity: 0.3 }]}
                accessibilityRole="button"
                accessibilityLabel="Hoàn tác"
              >
                <AppIcon name="undo" size={16} color={colors.tint} />
              </Pressable>
              <View style={[styles.undoSep, { backgroundColor: colors.separator }]} />
              <Pressable
                testID="editor-redo-button"
                disabled={redoStack.length === 0}
                onPress={handleRedo}
                hitSlop={6}
                style={[styles.undoBtn, redoStack.length === 0 && { opacity: 0.3 }]}
                accessibilityRole="button"
                accessibilityLabel="Làm lại"
              >
                <AppIcon name="redo" size={16} color={colors.tint} />
              </Pressable>
            </View>
          ) : null}

          {/* Compact floating measure pill ("Ô 5/32") */}
          <Pressable
            testID="editor-measure-pill"
            onPress={() => {
              hapticSelect();
              setMeasuresSheetOpen(true);
            }}
            style={({ pressed }) => [
              styles.measurePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
              pressed && { opacity: 0.8 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Chọn ô nhịp, đang ở ô ${safeMeasureIndex + 1} trên ${activeScore.measures.length}`}
          >
            <AppIcon name="grid" size={14} color={colors.tint} />
            <Text
              style={[styles.measurePillText, { color: colors.label }]}
              maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
            >
              Ô {safeMeasureIndex + 1}/{activeScore.measures.length}
            </Text>
          </Pressable>
        </View>

        {/* Wide iPad side inspector */}
        {wide ? (
          <View
            style={[
              styles.sideInspector,
              {
                backgroundColor: colors.groupedBg,
                borderLeftColor: colors.separator,
              },
            ]}
          >
            <View style={[styles.sideHeader, { borderBottomColor: colors.separator }]}>
              <Text style={[styles.sideTitle, { color: colors.label }]}>{inspectorTitle}</Text>
            </View>
            <ScrollView contentContainerStyle={styles.sideScroll}>{inspectorBody}</ScrollView>
          </View>
        ) : null}
      </View>

      {/* Apple Music-style Mini Player (only visible while playing) */}
      {isPlaying ? (
        <MiniPlayerBar
          isPlaying={isPlaying}
          bpm={playbackBpm}
          instrument={displaySettings.playbackInstrument}
          arpeggio={displaySettings.playbackArpeggio}
          runMode={displaySettings.playbackRunMode}
          activeMeasureIndex={playingPosition?.measureIndex ?? safeMeasureIndex}
          totalMeasures={activeScore.measures.length}
          onTogglePlay={handleTogglePlayback}
          onOpenSheet={() => setPlaybackSheetOpen(true)}
        />
      ) : null}

      {/* Fixed Apple Bottom Toolbar (<= 7 buttons, no horizontal scroll) */}
      <EditorToolbar
        score={activeScore}
        measureIndex={safeMeasureIndex}
        entryIndex={entryIndex}
        selected={selected}
        activeTab={activeTab}
        duration={duration}
        dotted={dotted}
        accidental={accidental}
        activeVerse={activeVerse}
        chordStyle={displaySettings.chordStyle}
        chordDensity={displaySettings.chordDensity}
        musicFont={displaySettings.musicFont}
        onChangeTab={tab => {
          setActiveTab(tab);
          if (!wide && tab === 'lyrics') {
            setInspectorSheetOpen(true);
          }
        }}
        onOpenMoreSheet={() => setInspectorSheetOpen(true)}
        onChooseDuration={chooseDuration}
        onToggleDotted={toggleDotted}
        onCycleAccidental={cycleAccidental}
        onDeleteEntry={deleteEntry}
        onChangeActiveVerse={setActiveVerse}
        onStepLyricNote={stepLyricNote}
        onQuickApplyChord={quickApplyChord}
        onQuickToggleSymbol={quickToggleSymbol}
      />

      {/* Fallback More ActionMenu Sheet (Web/Android) */}
      <ActionMenuSheet
        visible={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title={activeScore.title.trim() || 'Tùy chọn bản nhạc'}
        items={moreMenuItems}
      />

      {/* Song Info & Transpose Sheet */}
      <Sheet
        visible={songInfoOpen}
        onClose={() => setSongInfoOpen(false)}
        title="Thông tin bài & Giọng"
        doneLabel="Xong"
      >
        <GroupedSection title="Thông tin cơ bản">
          <View
            style={[
              styles.fieldRow,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.fieldLabel, { color: colors.secondaryLabel }]}>Tên bài</Text>
            <TextInput
              value={activeScore.title}
              onChangeText={title =>
                updateScore({ ...activeScore, title, updatedAt: Date.now() })
              }
              placeholder="Nhập tên bài hát…"
              placeholderTextColor={colors.tertiaryLabel}
              style={[styles.fieldInput, { color: colors.label }]}
            />
          </View>
          <View
            style={[
              styles.fieldRow,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.fieldLabel, { color: colors.secondaryLabel }]}>Tác giả</Text>
            <TextInput
              value={activeScore.composer}
              onChangeText={composer =>
                updateScore({ ...activeScore, composer, updatedAt: Date.now() })
              }
              placeholder="Tên tác giả…"
              placeholderTextColor={colors.tertiaryLabel}
              style={[styles.fieldInput, { color: colors.label }]}
            />
          </View>
          <View style={styles.fieldRow}>
            <Text style={[styles.fieldLabel, { color: colors.secondaryLabel }]}>Nhịp độ</Text>
            <TextInput
              value={activeScore.tempo}
              onChangeText={tempo =>
                updateScore({ ...activeScore, tempo, updatedAt: Date.now() })
              }
              placeholder="Ví dụ: Vừa phải, ♩ = 84"
              placeholderTextColor={colors.tertiaryLabel}
              style={[styles.fieldInput, { color: colors.label }]}
            />
          </View>
        </GroupedSection>

        <GroupedSection title="Số chỉ nhịp">
          <View style={styles.segmentPad}>
            <SegmentedControl
              options={METER_OPTIONS}
              value={activeScore.meter}
              onChange={changeMeter}
            />
          </View>
        </GroupedSection>

        <AppleButton
          testID="editor-pitch-pipe"
          label={`Bắt tông nhanh (${keyLabel(activeScore.key)})`}
          icon="volume"
          variant="tinted"
          onPress={() => {
            const pc = keyTonicPc(activeScore.key.fifths, activeScore.key.mode);
            playPitchPipe(pc, activeScore.key.mode, displaySettings.playbackInstrument);
          }}
        />

        <GroupedSection title="Đổi giọng (dịch toàn bộ bài & hợp âm)">
          <View style={styles.transposeStepRow}>
            <View style={{ flex: 1 }}>
              <AppleButton
                label="−½ cung"
                variant="secondary"
                onPress={() => handleTransposeStep(-1)}
              />
            </View>
            <View style={styles.keyPillCenter}>
              <Text style={[styles.keyPillValue, { color: colors.tint }]}>
                {keyLabel(activeScore.key)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <AppleButton
                label="+½ cung"
                variant="secondary"
                onPress={() => handleTransposeStep(1)}
              />
            </View>
          </View>

          {transposeWarning > 0 ? (
            <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
              <Text style={[styles.warnText, { color: colors.warning }]}>
                Có {transposeWarning} nốt vượt tầm khuông nhạc. Bạn có thể dịch cả bài lên hoặc xuống 1 quãng tám:
              </Text>
              <View style={styles.warnBtns}>
                <AppleButton
                  label="−1 quãng tám"
                  variant="secondary"
                  onPress={() => {
                    updateScore(shiftScoreOctave(activeScore, -1).score);
                    setTransposeWarning(0);
                  }}
                />
                <AppleButton
                  label="+1 quãng tám"
                  variant="secondary"
                  onPress={() => {
                    updateScore(shiftScoreOctave(activeScore, 1).score);
                    setTransposeWarning(0);
                  }}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.keyGrid}>
            {KEY_OPTIONS.map(opt => {
              const selectedKey =
                opt.fifths === activeScore.key.fifths && opt.mode === activeScore.key.mode;
              return (
                <Pressable
                  key={`${opt.fifths}-${opt.mode}`}
                  onPress={() => {
                    hapticSelect();
                    handleTransposeToKey({ fifths: opt.fifths, mode: opt.mode });
                  }}
                  style={[
                    styles.keyChip,
                    {
                      backgroundColor: selectedKey ? colors.tint : colors.fill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.keyChipText,
                      { color: selectedKey ? colors.onTint : colors.label },
                    ]}
                    numberOfLines={1}
                  >
                    {keyLabel(opt)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GroupedSection>
      </Sheet>

      {/* Measures Picker & Actions Sheet */}
      <Sheet
        visible={measuresSheetOpen}
        onClose={() => setMeasuresSheetOpen(false)}
        title="Chọn & Quản lý ô nhịp"
        subtitle={`Đang chọn ô ${safeMeasureIndex + 1} / ${activeScore.measures.length}`}
      >
        <View style={styles.measureActionRow}>
          <View style={{ flex: 1 }}>
            <AppleButton
              label="Thêm ô"
              icon="plus"
              onPress={() => {
                addMeasure();
                setMeasuresSheetOpen(false);
              }}
            />
          </View>
          <AppleButton
            label="Nhân bản"
            icon="duplicate"
            variant="tinted"
            onPress={() => {
              duplicateActiveMeasure();
              setMeasuresSheetOpen(false);
            }}
          />
          <AppleButton
            label="Xóa ô"
            icon="trash"
            variant="destructive"
            disabled={activeScore.measures.length <= 1}
            onPress={() => {
              deleteActiveMeasureWithUndo();
              setMeasuresSheetOpen(false);
            }}
          />
        </View>

        <GroupedSection title="Nhảy nhanh đến ô nhịp">
          <View style={styles.measureGrid}>
            {activeScore.measures.map((_, idx) => {
              const active = idx === safeMeasureIndex;
              return (
                <Pressable
                  key={idx}
                  onPress={() => {
                    hapticSelect();
                    selectMeasure(idx);
                    setMeasuresSheetOpen(false);
                  }}
                  style={[
                    styles.measureCell,
                    {
                      backgroundColor: active ? colors.tint : colors.fill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.measureCellText,
                      { color: active ? colors.onTint : colors.label },
                    ]}
                  >
                    {idx + 1}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GroupedSection>
      </Sheet>

      {/* Inspector "Thêm…" Sheet (phone) */}
      <Sheet
        visible={inspectorSheetOpen && !wide}
        onClose={() => setInspectorSheetOpen(false)}
        title={inspectorTitle}
        doneLabel="Xong"
      >
        <View style={[styles.inspectorCard, { backgroundColor: colors.surface }]}>
          {inspectorBody}
        </View>
      </Sheet>

      {/* Quick Display Sheet */}
      <Sheet
        visible={quickDisplayOpen}
        onClose={() => setQuickDisplayOpen(false)}
        title="Hiển thị khuông nhạc"
      >
        <GroupedSection title="Kiểu xem khuông">
          <View style={styles.segmentPad}>
            <SegmentedControl
              options={[
                { value: 'system' as SheetViewMode, label: 'Khuông nối tiếp' },
                { value: 'focus' as SheetViewMode, label: 'Phóng to 1 ô' },
              ]}
              value={viewMode}
              onChange={setViewMode}
            />
          </View>
        </GroupedSection>
        <GroupedSection title="Bố cục">
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Số ô mỗi dòng
            </Text>
            <SegmentedControl
              options={MEASURES_PER_ROW_OPTIONS}
              value={displaySettings.measuresPerRow}
              onChange={measuresPerRow =>
                setDisplaySettings({ ...displaySettings, measuresPerRow })
              }
            />
          </View>
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>Cỡ khuông</Text>
            <SegmentedControl
              options={STAFF_SCALE_OPTIONS}
              value={displaySettings.staffScale}
              onChange={staffScale => setDisplaySettings({ ...displaySettings, staffScale })}
            />
          </View>
          <ListRow
            title="Hiện hợp âm"
            trailing={
              <AppleToggle
                value={displaySettings.showChords}
                onValueChange={showChords =>
                  setDisplaySettings({ ...displaySettings, showChords })
                }
              />
            }
          />
          <ListRow
            title="Hiện lời bài hát"
            isLast
            trailing={
              <AppleToggle
                value={displaySettings.showLyrics}
                onValueChange={showLyrics =>
                  setDisplaySettings({ ...displaySettings, showLyrics })
                }
              />
            }
          />
        </GroupedSection>
      </Sheet>

      {/* Playback Sheet */}
      <PlaybackSheet
        visible={playbackSheetOpen}
        onClose={() => setPlaybackSheetOpen(false)}
        isPlaying={isPlaying}
        bpm={playbackBpm}
        instrument={displaySettings.playbackInstrument}
        arpeggio={displaySettings.playbackArpeggio}
        arpeggioPattern={displaySettings.playbackArpeggioPattern}
        melodyVolume={displaySettings.playbackMelodyVolume}
        chordVolume={displaySettings.playbackChordVolume}
        onChangeArpeggioPattern={playbackArpeggioPattern =>
          setDisplaySettings({ ...displaySettings, playbackArpeggioPattern })
        }
        onChangeMelodyVolume={playbackMelodyVolume =>
          setDisplaySettings({ ...displaySettings, playbackMelodyVolume })
        }
        onChangeChordVolume={playbackChordVolume =>
          setDisplaySettings({ ...displaySettings, playbackChordVolume })
        }
        runMode={displaySettings.playbackRunMode}
        playMelody={displaySettings.playbackMelody}
        playChords={displaySettings.playbackChords}
        playMetronome={displaySettings.playbackMetronome}
        countIn={displaySettings.playbackCountIn}
        tapAudition={displaySettings.playbackTapAudition}
        showTapAudition
        hasChords={hasChords}
        activeMeasureIndex={playingPosition?.measureIndex ?? safeMeasureIndex}
        totalMeasures={activeScore.measures.length}
        loopRange={loopRange}
        onTogglePlay={handleTogglePlayback}
        onPlayFromStart={handlePlayFromStart}
        onChangeBpm={next => setPlaybackBpm(clampPlaybackBpm(next))}
        onChangeInstrument={playbackInstrument =>
          setDisplaySettings({ ...displaySettings, playbackInstrument })
        }
        onToggleArpeggio={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackArpeggio: !displaySettings.playbackArpeggio,
          })
        }
        onChangeRunMode={playbackRunMode =>
          setDisplaySettings({ ...displaySettings, playbackRunMode })
        }
        onToggleMelody={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackMelody: !displaySettings.playbackMelody,
          })
        }
        onToggleChords={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackChords: !displaySettings.playbackChords,
          })
        }
        onToggleMetronome={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackMetronome: !displaySettings.playbackMetronome,
          })
        }
        onToggleCountIn={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackCountIn: !displaySettings.playbackCountIn,
          })
        }
        onToggleTapAudition={() =>
          setDisplaySettings({
            ...displaySettings,
            playbackTapAudition: !displaySettings.playbackTapAudition,
          })
        }
        onChangeLoopRange={setLoopRange}
        onQuickGenerateChords={handleQuickGenerateChords}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  missingRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  missingText: {
    ...typeScale.body,
  },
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
    paddingRight: spacing.sm,
    gap: 2,
  },
  backText: {
    ...typeScale.body,
  },
  titleCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    minHeight: TOUCH_MIN,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  songTitle: {
    fontFamily: uiFonts.songTitle,
    fontSize: 17,
    lineHeight: 22,
    flexShrink: 1,
  },
  songSub: {
    ...typeScale.caption1,
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  navIconBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyRow: {
    flex: 1,
    flexDirection: 'row',
  },
  canvasCol: {
    flex: 1,
    position: 'relative',
  },
  statusBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  statusBannerText: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  sheetScroll: {
    padding: spacing.md,
    paddingBottom: 72,
  },
  measurePill: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  undoPill: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
    overflow: 'hidden',
  },
  undoBtn: {
    width: 40,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoSep: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
  measurePillText: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  sideInspector: {
    width: 340,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  sideHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sideTitle: {
    ...typeScale.headline,
  },
  sideScroll: {
    padding: spacing.md,
  },
  inspectorCard: {
    borderRadius: radii.card,
    padding: spacing.md,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    minHeight: TOUCH_MIN + 4,
    gap: spacing.md,
  },
  fieldLabel: {
    ...typeScale.subheadline,
    width: 72,
  },
  fieldInput: {
    ...typeScale.body,
    flex: 1,
    paddingVertical: spacing.sm,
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
  transposeStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.sm,
  },
  keyPillCenter: {
    minWidth: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPillValue: {
    ...typeScale.headline,
  },
  warnBox: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radii.button,
    gap: spacing.sm,
  },
  warnText: {
    ...typeScale.footnote,
  },
  warnBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  keyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  keyChip: {
    minWidth: '30%',
    flexGrow: 1,
    minHeight: TOUCH_MIN - 4,
    borderRadius: radii.button,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyChipText: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  measureActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  measureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: spacing.md,
    gap: spacing.sm,
  },
  measureCell: {
    width: 52,
    height: TOUCH_MIN,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  measureCellText: {
    ...typeScale.headline,
  },
});
