import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StaffScale } from '../music/layout';
import type {
  ChordDensity,
  ChordStyle,
  PlaybackInstrument,
  PlaybackRunMode,
} from '../music/types';

const DISPLAY_SETTINGS_KEY = 'hymnsheet:display:v1';

export type MusicFontId = 'Bravura' | 'Leland' | 'Petaluma';
export type MeasuresPerRowSetting = 'auto' | 2 | 3 | 4 | 5 | 6;
export type AppThemeMode = 'system' | 'light' | 'dark';
export type VolumeLevel = 'soft' | 'normal' | 'loud';
export type ArpeggioPatternSetting = 'up-down' | 'ballad' | 'alberti' | 'guitar-strum';

export function volumeLevelToGain(level: VolumeLevel): number {
  return level === 'soft' ? 0.65 : level === 'loud' ? 1.25 : 1.0;
}

export type DisplaySettings = {
  appTheme: AppThemeMode;
  measuresPerRow: MeasuresPerRowSetting;
  musicFont: MusicFontId;
  staffScale: StaffScale;
  fitToWidth: boolean;
  showChords: boolean;
  showLyrics: boolean;
  chordStyle: ChordStyle;
  chordDensity: ChordDensity;
  playbackInstrument: PlaybackInstrument;
  playbackArpeggio: boolean;
  playbackArpeggioPattern: ArpeggioPatternSetting;
  playbackMelody: boolean;
  playbackChords: boolean;
  playbackMelodyVolume: VolumeLevel;
  playbackChordVolume: VolumeLevel;
  playbackMetronome: boolean;
  playbackCountIn: boolean;
  playbackTapAudition: boolean;
  playbackRunMode: PlaybackRunMode;
};

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  appTheme: 'system',
  measuresPerRow: 'auto',
  musicFont: 'Bravura',
  staffScale: 'normal',
  fitToWidth: true,
  showChords: true,
  showLyrics: true,
  chordStyle: 'expressive',
  chordDensity: 'auto',
  playbackInstrument: 'piano',
  playbackArpeggio: false,
  playbackArpeggioPattern: 'up-down',
  playbackMelody: true,
  playbackChords: true,
  playbackMelodyVolume: 'normal',
  playbackChordVolume: 'normal',
  playbackMetronome: false,
  playbackCountIn: true,
  playbackTapAudition: true,
  playbackRunMode: 'page',
};

export const MEASURES_PER_ROW_OPTIONS: readonly {
  value: MeasuresPerRowSetting;
  label: string;
}[] = [
  { value: 'auto', label: 'Tự động' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 6, label: '6' },
];

export const STAFF_SCALE_OPTIONS: readonly {
  value: StaffScale;
  label: string;
}[] = [
  { value: 'pdf', label: 'Siêu gọn' },
  { value: 'compact', label: 'Nhỏ gọn' },
  { value: 'normal', label: 'Vừa' },
  { value: 'large', label: 'Lớn' },
];

export const MUSIC_FONT_OPTIONS: readonly {
  id: MusicFontId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'Bravura', label: 'Bravura', subtitle: 'Nét đậm rõ, hiện đại' },
  { id: 'Leland', label: 'Leland', subtitle: 'Thanh mảnh, cổ điển' },
  { id: 'Petaluma', label: 'Petaluma', subtitle: 'Nét viết tay mềm mại' },
];

export function resolveMeasuresPerRow(
  setting: MeasuresPerRowSetting,
  containerWidth: number,
): number {
  if (setting !== 'auto') return setting;
  return containerWidth >= 680 ? 4 : 3;
}

/**
 * Exact ascender/upm ratio from each font's hhea table so native iOS/Android CoreText
 * never clips tall musical glyphs like treble clefs, flags, or rests.
 */
export function musicFontAscentRatio(font: MusicFontId): number {
  return font === 'Petaluma' ? 1.0 : 2.012;
}

export async function loadDisplaySettings(): Promise<DisplaySettings> {
  try {
    const raw = await AsyncStorage.getItem(DISPLAY_SETTINGS_KEY);
    if (!raw) return DEFAULT_DISPLAY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DisplaySettings>;
    const mpr = parsed.measuresPerRow;
    const validMpr: MeasuresPerRowSetting =
      mpr === 'auto' || mpr === 2 || mpr === 3 || mpr === 4 || mpr === 5 || mpr === 6
        ? mpr
        : DEFAULT_DISPLAY_SETTINGS.measuresPerRow;
    const font = parsed.musicFont;
    const validFont: MusicFontId =
      font === 'Bravura' || font === 'Leland' || font === 'Petaluma'
        ? font
        : DEFAULT_DISPLAY_SETTINGS.musicFont;
    const sc = parsed.staffScale;
    const validScale: StaffScale =
      sc === 'pdf' || sc === 'compact' || sc === 'normal' || sc === 'large'
        ? sc
        : DEFAULT_DISPLAY_SETTINGS.staffScale;
    const cs = parsed.chordStyle;
    const validChordStyle: ChordStyle =
      cs === 'basic' || cs === 'expressive' || cs === 'rich'
        ? cs
        : DEFAULT_DISPLAY_SETTINGS.chordStyle;
    const cd = parsed.chordDensity;
    const validChordDensity: ChordDensity =
      cd === 'auto' || cd === '1-per-bar' || cd === '2-per-bar'
        ? cd
        : DEFAULT_DISPLAY_SETTINGS.chordDensity;
    const pi = parsed.playbackInstrument;
    const validInstrument: PlaybackInstrument =
      pi === 'piano' || pi === 'organ' || pi === 'guitar'
        ? pi
        : DEFAULT_DISPLAY_SETTINGS.playbackInstrument;
    const at = parsed.appTheme;
    const validTheme: AppThemeMode =
      at === 'system' || at === 'light' || at === 'dark'
        ? at
        : DEFAULT_DISPLAY_SETTINGS.appTheme;
    const rm = parsed.playbackRunMode;
    const validRunMode: PlaybackRunMode =
      rm === 'page' || rm === 'ribbon' ? rm : DEFAULT_DISPLAY_SETTINGS.playbackRunMode;
    const ap = parsed.playbackArpeggioPattern;
    const validArpPattern: ArpeggioPatternSetting =
      ap === 'up-down' || ap === 'ballad' || ap === 'alberti' || ap === 'guitar-strum'
        ? ap
        : DEFAULT_DISPLAY_SETTINGS.playbackArpeggioPattern;
    const mv = parsed.playbackMelodyVolume;
    const validMelodyVol: VolumeLevel =
      mv === 'soft' || mv === 'normal' || mv === 'loud'
        ? mv
        : DEFAULT_DISPLAY_SETTINGS.playbackMelodyVolume;
    const cv = parsed.playbackChordVolume;
    const validChordVol: VolumeLevel =
      cv === 'soft' || cv === 'normal' || cv === 'loud'
        ? cv
        : DEFAULT_DISPLAY_SETTINGS.playbackChordVolume;
    return {
      appTheme: validTheme,
      measuresPerRow: validMpr,
      musicFont: validFont,
      staffScale: validScale,
      fitToWidth:
        typeof parsed.fitToWidth === 'boolean'
          ? parsed.fitToWidth
          : DEFAULT_DISPLAY_SETTINGS.fitToWidth,
      showChords:
        typeof parsed.showChords === 'boolean'
          ? parsed.showChords
          : DEFAULT_DISPLAY_SETTINGS.showChords,
      showLyrics:
        typeof parsed.showLyrics === 'boolean'
          ? parsed.showLyrics
          : DEFAULT_DISPLAY_SETTINGS.showLyrics,
      chordStyle: validChordStyle,
      chordDensity: validChordDensity,
      playbackInstrument: validInstrument,
      playbackArpeggio:
        typeof parsed.playbackArpeggio === 'boolean'
          ? parsed.playbackArpeggio
          : DEFAULT_DISPLAY_SETTINGS.playbackArpeggio,
      playbackArpeggioPattern: validArpPattern,
      playbackMelody:
        typeof parsed.playbackMelody === 'boolean'
          ? parsed.playbackMelody
          : DEFAULT_DISPLAY_SETTINGS.playbackMelody,
      playbackChords:
        typeof parsed.playbackChords === 'boolean'
          ? parsed.playbackChords
          : DEFAULT_DISPLAY_SETTINGS.playbackChords,
      playbackMelodyVolume: validMelodyVol,
      playbackChordVolume: validChordVol,
      playbackMetronome:
        typeof parsed.playbackMetronome === 'boolean'
          ? parsed.playbackMetronome
          : DEFAULT_DISPLAY_SETTINGS.playbackMetronome,
      playbackCountIn:
        typeof parsed.playbackCountIn === 'boolean'
          ? parsed.playbackCountIn
          : DEFAULT_DISPLAY_SETTINGS.playbackCountIn,
      playbackTapAudition:
        typeof parsed.playbackTapAudition === 'boolean'
          ? parsed.playbackTapAudition
          : DEFAULT_DISPLAY_SETTINGS.playbackTapAudition,
      playbackRunMode: validRunMode,
    };
  } catch {
    return DEFAULT_DISPLAY_SETTINGS;
  }
}

export async function saveDisplaySettings(settings: DisplaySettings): Promise<void> {
  await AsyncStorage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(settings));
}
