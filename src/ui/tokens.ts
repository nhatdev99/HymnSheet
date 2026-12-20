import { Platform, TextStyle } from 'react-native';
import type { SheetPalette } from '../theme';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 8,
  button: 10,
  card: 12,
  sheet: 16,
  pill: 999,
} as const;

export const TOUCH_MIN = 44;
export const MAX_FONT_SCALE_CHROME = 1.35;

const SYSTEM_UI_FONT = Platform.select({
  ios: undefined, // Uses native SF Pro
  android: undefined, // Uses native Roboto
  default:
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, sans-serif',
});

export const uiFonts = {
  system: SYSTEM_UI_FONT,
  songTitle: 'LoraMedium',
} as const;

export const typeScale: Record<
  | 'largeTitle'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'body'
  | 'callout'
  | 'subheadline'
  | 'footnote'
  | 'caption1'
  | 'caption2',
  TextStyle
> = {
  largeTitle: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  title1: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: 0.36,
  },
  title2: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: 0.35,
  },
  title3: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: 0.38,
  },
  headline: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.41,
  },
  body: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.41,
  },
  callout: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.32,
  },
  subheadline: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: -0.24,
  },
  footnote: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.08,
  },
  caption1: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },
  caption2: {
    fontFamily: SYSTEM_UI_FONT,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '500',
    letterSpacing: 0.07,
  },
};

export type AppColors = {
  isDark: boolean;
  /** Standard iOS screen background */
  bg: string;
  /** Standard iOS grouped table background (Settings / Library lists) */
  groupedBg: string;
  /** Primary card / row surface */
  surface: string;
  /** Secondary grouped / input surface */
  surfaceSecondary: string;
  /** Elevated sheet / modal surface */
  elevated: string;
  /** Translucent chrome bar fallback */
  chromeBg: string;
  /** Primary text */
  label: string;
  /** Secondary text */
  secondaryLabel: string;
  /** Tertiary / placeholder text */
  tertiaryLabel: string;
  /** Hairline separator */
  separator: string;
  /** Solid border */
  border: string;
  /** Brand accent green (#146753 light / #3FB58F dark) */
  tint: string;
  /** Soft tint background for selected pills & badges */
  tintSoft: string;
  /** Text/icon on solid tint button */
  onTint: string;
  /** Destructive red */
  danger: string;
  dangerSoft: string;
  /** Warning amber */
  warning: string;
  warningSoft: string;
  /** Subtle neutral fill for buttons/chips */
  fill: string;
  fillSecondary: string;
  /** Modal backdrop */
  backdrop: string;
  /** Status bar style */
  statusBarStyle: 'dark-content' | 'light-content';
};

export const LIGHT_COLORS: AppColors = {
  isDark: false,
  bg: '#FFFFFF',
  groupedBg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceSecondary: '#F2F2F7',
  elevated: '#FFFFFF',
  chromeBg: 'rgba(249, 249, 251, 0.92)',
  label: '#1C1C1E',
  secondaryLabel: '#636366',
  tertiaryLabel: '#8E8E93',
  separator: 'rgba(60, 60, 67, 0.16)',
  border: '#D1D1D6',
  tint: '#146753',
  tintSoft: 'rgba(20, 103, 83, 0.12)',
  onTint: '#FFFFFF',
  danger: '#D70015',
  dangerSoft: 'rgba(215, 0, 21, 0.10)',
  warning: '#B25000',
  warningSoft: 'rgba(255, 149, 0, 0.14)',
  fill: 'rgba(120, 120, 128, 0.12)',
  fillSecondary: 'rgba(120, 120, 128, 0.08)',
  backdrop: 'rgba(0, 0, 0, 0.38)',
  statusBarStyle: 'dark-content',
};

export const DARK_COLORS: AppColors = {
  isDark: true,
  bg: '#000000',
  groupedBg: '#000000',
  surface: '#1C1C1E',
  surfaceSecondary: '#2C2C2E',
  elevated: '#1C1C1E',
  chromeBg: 'rgba(28, 28, 30, 0.92)',
  label: '#FFFFFF',
  secondaryLabel: '#AEAEB2',
  tertiaryLabel: '#8E8E93',
  separator: 'rgba(84, 84, 88, 0.55)',
  border: '#38383A',
  tint: '#3FB58F',
  tintSoft: 'rgba(63, 181, 143, 0.18)',
  onTint: '#0B1D17',
  danger: '#FF453A',
  dangerSoft: 'rgba(255, 69, 58, 0.18)',
  warning: '#FFD60A',
  warningSoft: 'rgba(255, 214, 10, 0.18)',
  fill: 'rgba(120, 120, 128, 0.28)',
  fillSecondary: 'rgba(120, 120, 128, 0.18)',
  backdrop: 'rgba(0, 0, 0, 0.62)',
  statusBarStyle: 'light-content',
};

export const EDITOR_SHEET_LIGHT: SheetPalette = {
  id: 'light',
  label: 'Sáng',
  screenBg: '#FFFFFF',
  rowBg: '#FFFFFF',
  rowBorder: '#E5E5EA',
  staffLine: '#636366',
  ink: '#1C1C1E',
  noteHollowFill: '#FFFFFF',
  chord: '#146753',
  muted: '#636366',
  sectionBg: '#F9E3A6',
  sectionText: '#1C1C1E',
  keyBadgeBg: 'rgba(20, 103, 83, 0.12)',
  keyBadgeText: '#146753',
  navBg: '#F2F2F7',
  accentSoft: 'rgba(20, 103, 83, 0.12)',
  chromeBg: 'rgba(255, 255, 255, 0.94)',
  chromeBorder: '#E5E5EA',
  chromeText: '#1C1C1E',
  chromeMuted: '#636366',
  chromeButtonBg: '#F2F2F7',
  chromeButtonActiveBg: '#146753',
  chromeButtonActiveText: '#FFFFFF',
  statusBarStyle: 'dark-content',
};

export const EDITOR_SHEET_DARK: SheetPalette = {
  id: 'dark',
  label: 'Tối',
  screenBg: '#000000',
  rowBg: '#1C1C1E',
  rowBorder: '#2C2C2E',
  staffLine: '#8E8E93',
  ink: '#F2F2F7',
  noteHollowFill: '#1C1C1E',
  chord: '#5ED4AA',
  muted: '#AEAEB2',
  sectionBg: '#2C3B34',
  sectionText: '#F6C96C',
  keyBadgeBg: 'rgba(63, 181, 143, 0.2)',
  keyBadgeText: '#5ED4AA',
  navBg: '#2C2C2E',
  accentSoft: 'rgba(63, 181, 143, 0.18)',
  chromeBg: 'rgba(28, 28, 30, 0.94)',
  chromeBorder: '#38383A',
  chromeText: '#FFFFFF',
  chromeMuted: '#AEAEB2',
  chromeButtonBg: '#2C2C2E',
  chromeButtonActiveBg: '#3FB58F',
  chromeButtonActiveText: '#0B1D17',
  statusBarStyle: 'light-content',
};
