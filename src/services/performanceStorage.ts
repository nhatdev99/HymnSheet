import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Score } from '../music/types';
import type { StageThemeId } from '../theme';

const SETLISTS_KEY = 'hymnsheet:setlists:v1';
const PERFORMANCE_PREFS_KEY = 'hymnsheet:performance:v1';

export type Setlist = {
  id: string;
  name: string;
  scoreIds: string[];
  updatedAt: number;
};

export type PerformancePrefs = {
  stageTheme: StageThemeId;
  scrollSpeed: number;
  edgeTapPageTurn: boolean;
};

export const DEFAULT_PERFORMANCE_PREFS: PerformancePrefs = {
  stageTheme: 'light',
  scrollSpeed: 1.0,
  edgeTapPageTurn: true,
};

export function createSetlist(name: string, scoreIds: string[] = []): Setlist {
  return {
    id: 'sl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: name.trim() || 'Danh sách mới',
    scoreIds: [...scoreIds],
    updatedAt: Date.now(),
  };
}

/**
 * Resolves an ordered list of score IDs against the current library,
 * silently skipping any songs that were deleted.
 */
export function resolveSetlistScores(allScores: Score[], scoreIds: string[]): Score[] {
  const byId = new Map<string, Score>();
  for (const s of allScores) {
    byId.set(s.id, s);
  }
  const resolved: Score[] = [];
  for (const id of scoreIds) {
    const found = byId.get(id);
    if (found) resolved.push(found);
  }
  return resolved;
}

export async function loadSetlists(): Promise<Setlist[]> {
  try {
    const raw = await AsyncStorage.getItem(SETLISTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: Setlist[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<Setlist>;
      if (
        typeof rec.id === 'string' &&
        typeof rec.name === 'string' &&
        Array.isArray(rec.scoreIds)
      ) {
        valid.push({
          id: rec.id,
          name: rec.name,
          scoreIds: rec.scoreIds.filter((x): x is string => typeof x === 'string'),
          updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export async function saveSetlists(setlists: Setlist[]): Promise<void> {
  await AsyncStorage.setItem(SETLISTS_KEY, JSON.stringify(setlists));
}

export async function loadPerformancePrefs(): Promise<PerformancePrefs> {
  try {
    const raw = await AsyncStorage.getItem(PERFORMANCE_PREFS_KEY);
    if (!raw) return DEFAULT_PERFORMANCE_PREFS;
    const parsed = JSON.parse(raw) as Partial<PerformancePrefs>;
    const theme = parsed.stageTheme;
    const validTheme: StageThemeId =
      theme === 'light' || theme === 'sepia' || theme === 'dark'
        ? theme
        : DEFAULT_PERFORMANCE_PREFS.stageTheme;
    const speed =
      typeof parsed.scrollSpeed === 'number' &&
      Number.isFinite(parsed.scrollSpeed) &&
      parsed.scrollSpeed >= 0.5 &&
      parsed.scrollSpeed <= 2.0
        ? Math.round(parsed.scrollSpeed * 10) / 10
        : DEFAULT_PERFORMANCE_PREFS.scrollSpeed;
    return {
      stageTheme: validTheme,
      scrollSpeed: speed,
      edgeTapPageTurn:
        typeof parsed.edgeTapPageTurn === 'boolean'
          ? parsed.edgeTapPageTurn
          : DEFAULT_PERFORMANCE_PREFS.edgeTapPageTurn,
    };
  } catch {
    return DEFAULT_PERFORMANCE_PREFS;
  }
}

export async function savePerformancePrefs(prefs: PerformancePrefs): Promise<void> {
  await AsyncStorage.setItem(PERFORMANCE_PREFS_KEY, JSON.stringify(prefs));
}
