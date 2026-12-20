import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createScore,
  duplicateScore,
  readScores,
  Score,
} from '../score';
import { createSampleHymnScore } from '../music/sampleScore';

const STORAGE_KEY = 'hymnsheet:scores:v1';
const SEEDED_KEY = 'hymnsheet:seeded:v1';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
  loadDisplaySettings,
  saveDisplaySettings,
} from '../services/displaySettings';
import {
  loadSetlists,
  resolveSetlistScores,
  saveSetlists,
  Setlist,
} from '../services/performanceStorage';

export type PerformanceSession = {
  scoreIds: string[];
  initialIndex: number;
  title: string;
};

export type ToastState = {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

type AppStateContextValue = {
  scores: Score[] | null;
  setlists: Setlist[];
  displaySettings: DisplaySettings;
  loadError: boolean;
  saveStatus: string;
  exportTarget: Score | null;
  performanceSession: PerformanceSession | null;
  scanOpen: boolean;
  scanAppendScoreId: string | null;
  toast: ToastState | null;
  retryLoad: () => void;
  retryWrite: () => void;
  addScore: () => Score;
  importNewScore: (imported: Score) => Score;
  appendScannedMeasures: (targetScoreId: string | null, imported: Score) => Score;
  updateScore: (next: Score) => void;
  togglePinScore: (id: string) => void;
  cloneScore: (target: Score) => Score;
  deleteScore: (id: string) => void;
  restoreLibraryBackup: (incomingScores: Score[], incomingSetlists: Setlist[]) => {
    addedScores: number;
    addedSetlists: number;
  };
  setDisplaySettings: (next: DisplaySettings) => void;
  setSetlists: (next: Setlist[]) => void;
  openExport: (score: Score | null) => void;
  openPerformanceForScore: (targetId: string) => void;
  openPerformanceForSetlist: (setlist: Setlist) => void;
  closePerformance: () => void;
  openScan: (appendToScoreId?: string | null) => void;
  closeScan: () => void;
  showToast: (message: string, actionLabel?: string, onAction?: () => void) => void;
  dismissToast: () => void;
};

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [scores, setScores] = useState<Score[] | null>(null);
  const [setlists, setSetlistsState] = useState<Setlist[]>([]);
  const [displaySettings, setDisplaySettingsState] = useState<DisplaySettings>(
    DEFAULT_DISPLAY_SETTINGS,
  );
  const [loadError, setLoadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const [writeAttempt, setWriteAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState('Đã lưu');
  const writeQueue = useRef(Promise.resolve());
  const loadedScores = useRef<Score[] | null>(null);

  const [exportTarget, setExportTarget] = useState<Score | null>(null);
  const [performanceSession, setPerformanceSession] = useState<PerformanceSession | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanAppendScoreId, setScanAppendScoreId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadDisplaySettings().then(setDisplaySettingsState);
    loadSetlists().then(setSetlistsState);
  }, []);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(SEEDED_KEY)])
      .then(([rawScores, seeded]) => {
        if (!active) return;
        const result = readScores(rawScores);
        if (result.length === 0 && !seeded) {
          const sample = createSampleHymnScore();
          const initial = [sample];
          AsyncStorage.setItem(SEEDED_KEY, '1').catch(() => {});
          AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(initial)).catch(() => {});
          loadedScores.current = initial;
          setScores(initial);
        } else {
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
    const timer = setTimeout(() => {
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
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [scores, writeAttempt]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      const id = Date.now();
      setToast({ id, message, actionLabel, onAction });
      toastTimerRef.current = setTimeout(() => {
        setToast(prev => (prev?.id === id ? null : prev));
        toastTimerRef.current = null;
      }, actionLabel ? 5500 : 3200);
    },
    [],
  );

  const setDisplaySettings = useCallback((next: DisplaySettings) => {
    setDisplaySettingsState(next);
    saveDisplaySettings(next).catch(() => {});
  }, []);

  const setSetlists = useCallback((next: Setlist[]) => {
    setSetlistsState(next);
    saveSetlists(next).catch(() => {});
  }, []);

  const addScore = useCallback(() => {
    const next = createScore();
    setScores(previous => [next, ...(previous ?? [])]);
    return next;
  }, []);

  const importNewScore = useCallback((imported: Score) => {
    setScores(previous => [imported, ...(previous ?? [])]);
    return imported;
  }, []);

  const updateScore = useCallback((next: Score) => {
    setScores(previous => previous?.map(item => (item.id === next.id ? next : item)) ?? null);
  }, []);

  const togglePinScore = useCallback((id: string) => {
    setScores(previous =>
      previous?.map(item =>
        item.id === id ? { ...item, pinned: !item.pinned } : item,
      ) ?? null,
    );
  }, []);

  const restoreLibraryBackup = useCallback(
    (incomingScores: Score[], incomingSetlists: Setlist[]) => {
      let addedScores = 0;
      let addedSetlists = 0;
      setScores(previous => {
        const existing = previous ?? [];
        const existingIds = new Set(existing.map(s => s.id));
        const toAdd = incomingScores.filter(s => !existingIds.has(s.id));
        addedScores = toAdd.length;
        return [...toAdd, ...existing];
      });
      setSetlistsState(previous => {
        const existingIds = new Set(previous.map(s => s.id));
        const toAdd = incomingSetlists.filter(s => !existingIds.has(s.id));
        addedSetlists = toAdd.length;
        const merged = [...toAdd, ...previous];
        saveSetlists(merged).catch(() => {});
        return merged;
      });
      return { addedScores, addedSetlists };
    },
    [],
  );

  const appendScannedMeasures = useCallback(
    (targetScoreId: string | null, imported: Score) => {
      let resultScore = imported;
      setScores(previous => {
        const list = previous ?? [];
        const target = targetScoreId ? list.find(s => s.id === targetScoreId) : undefined;
        if (!target) {
          return [imported, ...list];
        }
        const merged: Score = {
          ...target,
          verseCount: Math.max(target.verseCount, imported.verseCount),
          measures: [...target.measures, ...imported.measures],
          updatedAt: Date.now(),
        };
        resultScore = merged;
        return list.map(item => (item.id === target.id ? merged : item));
      });
      return resultScore;
    },
    [],
  );

  const cloneScore = useCallback(
    (target: Score) => {
      const copy = duplicateScore(target);
      setScores(previous => [copy, ...(previous ?? [])]);
      showToast(`Đã nhân bản "${target.title.trim() || 'Bản nhạc'}".`);
      return copy;
    },
    [showToast],
  );

  const deleteScore = useCallback(
    (id: string) => {
      let deletedItem: Score | null = null;
      let deletedIndex = 0;
      setScores(previous => {
        if (!previous) return previous;
        const idx = previous.findIndex(item => item.id === id);
        if (idx < 0) return previous;
        deletedItem = previous[idx];
        deletedIndex = idx;
        return previous.filter(item => item.id !== id);
      });
      if (deletedItem) {
        const restored = deletedItem as Score;
        showToast(
          `Đã xóa "${restored.title.trim() || 'Bản nhạc'}".`,
          'Hoàn tác',
          () => {
            setScores(prev => {
              const list = prev ?? [];
              if (list.some(s => s.id === restored.id)) return list;
              const copy = [...list];
              copy.splice(Math.min(deletedIndex, copy.length), 0, restored);
              return copy;
            });
            dismissToast();
          },
        );
      }
    },
    [showToast, dismissToast],
  );

  const openPerformanceForScore = useCallback(
    (targetId: string) => {
      if (!scores || scores.length === 0) return;
      const ids = scores.map(item => item.id);
      const idx = Math.max(0, ids.indexOf(targetId));
      setPerformanceSession({
        scoreIds: ids,
        initialIndex: idx,
        title: 'Thư viện',
      });
    },
    [scores],
  );

  const openPerformanceForSetlist = useCallback(
    (setlist: Setlist) => {
      if (!scores) return;
      const resolved = resolveSetlistScores(scores, setlist.scoreIds);
      if (resolved.length === 0) {
        showToast('Danh sách hát chưa có bản nhạc nào.');
        return;
      }
      setPerformanceSession({
        scoreIds: resolved.map(item => item.id),
        initialIndex: 0,
        title: setlist.name,
      });
    },
    [scores, showToast],
  );

  const openScan = useCallback((appendToScoreId?: string | null) => {
    setScanAppendScoreId(appendToScoreId ?? null);
    setScanOpen(true);
  }, []);

  const closeScan = useCallback(() => {
    setScanOpen(false);
    setScanAppendScoreId(null);
  }, []);

  const value = useMemo<AppStateContextValue>(
    () => ({
      scores,
      setlists,
      displaySettings,
      loadError,
      saveStatus,
      exportTarget,
      performanceSession,
      scanOpen,
      scanAppendScoreId,
      toast,
      retryLoad: () => setReadAttempt(n => n + 1),
      retryWrite: () => setWriteAttempt(n => n + 1),
      addScore,
      importNewScore,
      appendScannedMeasures,
      updateScore,
      togglePinScore,
      cloneScore,
      deleteScore,
      restoreLibraryBackup,
      setDisplaySettings,
      setSetlists,
      openExport: setExportTarget,
      openPerformanceForScore,
      openPerformanceForSetlist,
      closePerformance: () => setPerformanceSession(null),
      openScan,
      closeScan,
      showToast,
      dismissToast,
    }),
    [
      scores,
      setlists,
      displaySettings,
      loadError,
      saveStatus,
      exportTarget,
      performanceSession,
      scanOpen,
      scanAppendScoreId,
      toast,
      addScore,
      importNewScore,
      appendScannedMeasures,
      updateScore,
      togglePinScore,
      cloneScore,
      deleteScore,
      restoreLibraryBackup,
      setDisplaySettings,
      setSetlists,
      openPerformanceForScore,
      openPerformanceForSetlist,
      openScan,
      closeScan,
      showToast,
      dismissToast,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}
