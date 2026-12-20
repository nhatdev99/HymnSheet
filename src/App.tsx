import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BeVietnamPro_400Regular,
  BeVietnamPro_600SemiBold,
} from '@expo-google-fonts/be-vietnam-pro';
import { Lora_500Medium } from '@expo-google-fonts/lora';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import { BlurView } from 'expo-blur';
import { useFonts } from 'expo-font';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExportModal } from './components/ExportModal';
import { OnboardingModal } from './components/OnboardingModal';
import { PerformanceScreen } from './components/PerformanceScreen';
import { ScanScreen } from './components/ScanScreen';
import { EditorScreen } from './screens/EditorScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { PracticeScreen } from './screens/PracticeScreen';
import { SetlistsScreen } from './screens/SetlistsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { resolveSetlistScores } from './services/performanceStorage';
import { AppStateProvider, useAppState } from './state/AppStateContext';
import {
  AppIcon,
  AppThemeProvider,
  spacing,
  ToastBanner,
  useAppTheme,
} from './ui';

const ONBOARDING_KEY = 'hymnsheet:onboarding:v1';

type RootStackParamList = {
  MainTabs: undefined;
  Editor: { scoreId: string };
};

type MainTabParamList = {
  Library: undefined;
  Setlists: undefined;
  Practice: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function LibraryTabWrapper() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <LibraryScreen
      onOpenEditor={scoreId => navigation.navigate('Editor', { scoreId })}
    />
  );
}

function EditorRouteWrapper() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Editor'>>();
  return (
    <EditorScreen
      scoreId={route.params.scoreId}
      onGoBack={() => {
        if (navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigation.navigate('MainTabs');
        }
      }}
    />
  );
}

function MainTabsNavigator({ onReplayOnboarding }: { onReplayOnboarding: () => void }) {
  const { colors, isDark } = useAppTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.tint,
        tabBarInactiveTintColor: colors.secondaryLabel,
        tabBarStyle: {
          backgroundColor: Platform.OS === 'ios' ? 'transparent' : colors.surface,
          borderTopColor: colors.separator,
          borderTopWidth: StyleSheet.hairlineWidth,
          position: Platform.OS === 'ios' ? 'absolute' : 'relative',
          elevation: 0,
        },
        tabBarBackground:
          Platform.OS === 'ios'
            ? () => (
                <BlurView
                  tint={isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
                  intensity={85}
                  style={styles.fill}
                />
              )
            : undefined,
      }}
    >
      <Tab.Screen
        name="Library"
        component={LibraryTabWrapper}
        options={{
          title: 'Thư viện',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="library" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Setlists"
        component={SetlistsScreen}
        options={{
          title: 'Danh sách',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="setlist" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Practice"
        component={PracticeScreen}
        options={{
          title: 'Luyện tập',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="ear" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Settings"
        options={{
          title: 'Cài đặt',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="settings" size={size} color={color} />
          ),
        }}
      >
        {() => <SettingsScreen onReplayOnboarding={onReplayOnboarding} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function AppShell() {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const {
    scores,
    displaySettings,
    setDisplaySettings,
    updateScore,
    importNewScore,
    appendScannedMeasures,
    exportTarget,
    openExport,
    performanceSession,
    closePerformance,
    scanOpen,
    scanAppendScoreId,
    closeScan,
    toast,
    dismissToast,
  } = useAppState();

  const navRef = React.useRef<any>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY)
      .then(seen => {
        if (!seen) setOnboardingOpen(true);
      })
      .catch(() => {});
  }, []);

  function completeOnboarding() {
    setOnboardingOpen(false);
    AsyncStorage.setItem(ONBOARDING_KEY, '1').catch(() => {});
  }

  const navTheme = useMemo(
    () => ({
      ...(isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
        primary: colors.tint,
        background: colors.groupedBg,
        card: colors.surface,
        text: colors.label,
        border: colors.separator,
        notification: colors.tint,
      },
    }),
    [colors, isDark],
  );

  // Full-screen Performance Mode
  if (performanceSession && scores) {
    const queue = resolveSetlistScores(scores, performanceSession.scoreIds);
    return (
      <PerformanceScreen
        queue={queue}
        initialIndex={performanceSession.initialIndex}
        queueTitle={performanceSession.title}
        displaySettings={displaySettings}
        onChangeDisplaySettings={setDisplaySettings}
        onSaveTransposedScore={updateScore}
        onEditScore={scoreId => {
          closePerformance();
          navRef.current?.navigate('Editor', { scoreId });
        }}
        onClose={closePerformance}
      />
    );
  }

  // Full-screen Scan Mode
  if (scanOpen) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.groupedBg }]}>
        <StatusBar barStyle={colors.statusBarStyle} />
        <ScanScreen
          canAppendToActive={Boolean(scanAppendScoreId)}
          displaySettings={displaySettings}
          onCreateNew={imported => {
            const created = importNewScore(imported);
            closeScan();
            navRef.current?.navigate('Editor', { scoreId: created.id });
          }}
          onAppendMeasures={imported => {
            const merged = appendScannedMeasures(scanAppendScoreId, imported);
            closeScan();
            navRef.current?.navigate('Editor', { scoreId: merged.id });
          }}
          onClose={closeScan}
        />
      </SafeAreaView>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.groupedBg }]}>
      <StatusBar barStyle={colors.statusBarStyle} />
      <NavigationContainer ref={navRef} theme={navTheme}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
            statusBarStyle: isDark ? 'light' : 'dark',
          }}
        >
          <Stack.Screen name="MainTabs">
            {() => <MainTabsNavigator onReplayOnboarding={() => setOnboardingOpen(true)} />}
          </Stack.Screen>
          <Stack.Screen name="Editor" component={EditorRouteWrapper} />
        </Stack.Navigator>
      </NavigationContainer>

      <OnboardingModal visible={onboardingOpen} onDone={completeOnboarding} />

      <ExportModal
        visible={exportTarget !== null}
        score={exportTarget}
        displaySettings={displaySettings}
        onClose={() => openExport(null)}
      />

      {toast ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.toastWrap,
            { bottom: Math.max(insets.bottom, spacing.md) + 64 },
          ]}
        >
          <ToastBanner
            message={toast.message}
            actionLabel={toast.actionLabel}
            onAction={toast.onAction}
            onDismiss={dismissToast}
          />
        </View>
      ) : null}
    </View>
  );
}

function ThemedRoot() {
  const { displaySettings } = useAppState();
  return (
    <AppThemeProvider themeMode={displaySettings.appTheme}>
      <AppShell />
    </AppThemeProvider>
  );
}

export default function App() {
  const [fontReady, fontError] = useFonts({
    Bravura: require('../assets/Bravura.otf'),
    Leland: require('../assets/Leland.otf'),
    Petaluma: require('../assets/Petaluma.otf'),
    ionicons: require('../assets/Ionicons.ttf'),
    BeVietnamRegular: BeVietnamPro_400Regular,
    BeVietnamSemiBold: BeVietnamPro_600SemiBold,
    LoraMedium: Lora_500Medium,
  });

  if (!fontReady && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <ThemedRoot />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  toastWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    maxWidth: 460,
    alignSelf: 'center',
  },
});
