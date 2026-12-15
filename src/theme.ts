export const palette = {
  background: '#f7f6ef',
  paper: '#fffefa',
  input: '#f7f8f3',
  ink: '#172f2b',
  muted: '#50655d',
  border: '#dce4da',
  accent: '#146753',
  accentSoft: '#e2f0e8',
  dark: '#123830',
  darkText: '#f8f5e9',
  gold: '#f9d694',
  danger: '#a22f34',
};

export const fonts = {
  body: 'BeVietnamRegular',
  strong: 'BeVietnamSemiBold',
  display: 'LoraMedium',
};

export type StageThemeId = 'light' | 'sepia' | 'dark';

export type SheetPalette = {
  id: StageThemeId;
  label: string;
  screenBg: string;
  rowBg: string;
  rowBorder: string;
  staffLine: string;
  ink: string;
  noteHollowFill: string;
  chord: string;
  muted: string;
  sectionBg: string;
  sectionText: string;
  keyBadgeBg: string;
  keyBadgeText: string;
  navBg: string;
  accentSoft: string;
  chromeBg: string;
  chromeBorder: string;
  chromeText: string;
  chromeMuted: string;
  chromeButtonBg: string;
  chromeButtonActiveBg: string;
  chromeButtonActiveText: string;
  statusBarStyle: 'dark-content' | 'light-content';
};

export const SHEET_THEMES: Record<StageThemeId, SheetPalette> = {
  light: {
    id: 'light',
    label: 'Sáng',
    screenBg: '#f7f6ef',
    rowBg: '#fffefa',
    rowBorder: '#dce4da',
    staffLine: '#657973',
    ink: '#172f2b',
    noteHollowFill: '#fffefa',
    chord: '#146753',
    muted: '#50655d',
    sectionBg: '#f9d694',
    sectionText: '#172f2b',
    keyBadgeBg: '#e2f0e8',
    keyBadgeText: '#146753',
    navBg: '#f6f2e7',
    accentSoft: '#e2f0e8',
    chromeBg: 'rgba(255, 254, 250, 0.96)',
    chromeBorder: '#dce4da',
    chromeText: '#172f2b',
    chromeMuted: '#50655d',
    chromeButtonBg: '#f0f3ec',
    chromeButtonActiveBg: '#146753',
    chromeButtonActiveText: '#fffefa',
    statusBarStyle: 'dark-content',
  },
  sepia: {
    id: 'sepia',
    label: 'Dịu mắt',
    screenBg: '#efe8d8',
    rowBg: '#f8f2e4',
    rowBorder: '#dfd3be',
    staffLine: '#847460',
    ink: '#2a2017',
    noteHollowFill: '#f8f2e4',
    chord: '#0f5c4a',
    muted: '#72624f',
    sectionBg: '#e8cfa0',
    sectionText: '#2a2017',
    keyBadgeBg: '#e3ebd9',
    keyBadgeText: '#0f5c4a',
    navBg: '#ede3cf',
    accentSoft: '#e2ead9',
    chromeBg: 'rgba(248, 242, 228, 0.96)',
    chromeBorder: '#d9ccb5',
    chromeText: '#2a2017',
    chromeMuted: '#72624f',
    chromeButtonBg: '#ece3d0',
    chromeButtonActiveBg: '#146753',
    chromeButtonActiveText: '#fffefa',
    statusBarStyle: 'dark-content',
  },
  dark: {
    id: 'dark',
    label: 'Tối sân khấu',
    screenBg: '#0c1211',
    rowBg: '#141e1c',
    rowBorder: '#253632',
    staffLine: '#6c837c',
    ink: '#f2efe4',
    noteHollowFill: '#141e1c',
    chord: '#f6c96c',
    muted: '#9bb0a9',
    sectionBg: '#233933',
    sectionText: '#f6c96c',
    keyBadgeBg: '#1d362f',
    keyBadgeText: '#8de0c2',
    navBg: '#1f2e2b',
    accentSoft: '#1f3b33',
    chromeBg: 'rgba(18, 28, 26, 0.96)',
    chromeBorder: '#2a3e39',
    chromeText: '#f2efe4',
    chromeMuted: '#9bb0a9',
    chromeButtonBg: '#1d2b28',
    chromeButtonActiveBg: '#f6c96c',
    chromeButtonActiveText: '#12211d',
    statusBarStyle: 'light-content',
  },
};

export const STAGE_THEME_OPTIONS: readonly SheetPalette[] = [
  SHEET_THEMES.light,
  SHEET_THEMES.sepia,
  SHEET_THEMES.dark,
];
