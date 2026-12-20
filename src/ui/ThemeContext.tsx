import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { AppThemeMode } from '../services/displaySettings';
import type { SheetPalette } from '../theme';
import {
  AppColors,
  DARK_COLORS,
  EDITOR_SHEET_DARK,
  EDITOR_SHEET_LIGHT,
  LIGHT_COLORS,
} from './tokens';

type ThemeContextValue = {
  themeMode: AppThemeMode;
  isDark: boolean;
  colors: AppColors;
  editorSheetPalette: SheetPalette;
};

const ThemeContext = createContext<ThemeContextValue>({
  themeMode: 'system',
  isDark: false,
  colors: LIGHT_COLORS,
  editorSheetPalette: EDITOR_SHEET_LIGHT,
});

export function AppThemeProvider({
  themeMode,
  children,
}: {
  themeMode: AppThemeMode;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const isDark =
    themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      isDark,
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
      editorSheetPalette: isDark ? EDITOR_SHEET_DARK : EDITOR_SHEET_LIGHT,
    }),
    [themeMode, isDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
