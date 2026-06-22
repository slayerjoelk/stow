import { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, Switch, ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { configurePurchases } from '@/lib/revenuecat';
import { createTheme, type FullTheme } from '@/lib/design-system';
import { posthog } from '@/lib/posthog';
import { useAuth } from '@/hooks/useAuth';

const THEME_STORAGE_KEY = '@stow/theme_preference';
const OFFLINE_STORAGE_KEY = '@stow/offline_mode';

export default function RootLayout(): JSX.Element {
  const [theme, setTheme] = useState<FullTheme>(() =>
    createTheme('dark', 'Never lose a receipt again')
  );
  const [themeName, setThemeName] = useState<string>('dark');
  const [isReady, setIsReady] = useState<boolean>(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [retryCount, setRetryCount] = useState<number>(0);
  const { user } = useAuth();

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(THEME_STORAGE_KEY).then((saved) => {
      if (cancelled) return;
      const name = saved ?? 'dark';
      setThemeName(name);
      setTheme(createTheme(name, 'Never lose a receipt again'));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const initialize = useCallback(async () => {
    try {
      setInitError(null);

      const offlinePref = await AsyncStorage.getItem(OFFLINE_STORAGE_KEY);
      const offline = offlinePref === 'true';
      setIsOfflineMode(offline);

      if (!offline) {
        await configurePurchases();
      }

      posthog.capture('app_initialized', {
        theme: themeName,
        offline_mode: offline,
        authenticated: !!user,
      });

      setIsReady(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to initialize Stow';
      setInitError(message);
      posthog.capture('app_init_failed', {
        error: message,
        retry_count: retryCount,
      });
    }
  }, [retryCount, user, themeName]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const handleRetry = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    posthog.capture('init_retry_pressed', { retry_count: retryCount });
    setRetryCount((c) => c + 1);
  };

  const handleToggleOffline = async (value: boolean) => {
    Haptics.selectionAsync();
    await AsyncStorage.setItem(OFFLINE_STORAGE_KEY, value ? 'true' : 'false');
    posthog.capture('offline_mode_toggled', { enabled: value });
    setIsOfflineMode(value);
    setRetryCount((c) => c + 1);
  };

  const handleThemeCycle = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = themeName === 'dark' ? 'light' : 'dark';
    await AsyncStorage.setItem(THEME_STORAGE_KEY, next);
    posthog.capture('theme_cycled', { from: themeName, to: next });
    setThemeName(next);
    setTheme(createTheme(next, 'Never lose a receipt again'));
  };

  return (
    <SafeAreaProvider>
      <StatusBar style={themeName === 'dark' ? 'light' : 'dark'} />
      <View className="flex-1 bg-dsBackground">
        <Stack
          screenOptions={{
            headerTintColor: theme.palette.primary,
            headerStyle: { backgroundColor: theme.palette.background },
            contentStyle: { backgroundColor: theme.palette.background },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="add"
            options={{ presentation: 'modal', title: 'New Receipt' }}
          />
          <Stack.Screen
            name="receipt/[id]"
            options={{ title: 'Receipt Details' }}
          />
        </Stack>

        {!isReady && (
          <View
            className="absolute left-0 right-0 top-0 bottom-0 bg-dsBackground/95 items-center justify-center px-6"
            pointerEvents="auto"
          >
            {initError ? (
              <Animated.View
                entering={FadeIn.duration(300)}
                className="w-full max-w-sm"
              >
                <View className="bg-dsSurface rounded-2xl p-6 items-center shadow-lg border border-dsBorder">
                  <Text className="text-dsDanger text-lg font-bold mb-2 text-center">
                    Setup Interrupted
                  </Text>
                  <Text className="text-dsTextSecondary text-center mb-6 leading-5">
                    {initError}
                  </Text>

                  <TouchableOpacity
                    onPress={handleRetry}
                    className="bg-dsPrimary w-full py-3.5 rounded-xl items-center mb-4 active:opacity-90"
                    accessibilityLabel="Retry app initialization"
                    accessibilityRole="button"
                  >
                    <Text className="text-dsTextInverse font-semibold text-base">
                      Try Again
                    </Text>
                  </TouchableOpacity>

                  <View className="flex-row items-center justify-between w-full mb-4 px-1">
                    <Text className="text-dsTextSecondary text-base">
                      Continue Offline
                    </Text>
                    <Switch
                      value={isOfflineMode}
                      onValueChange={handleToggleOffline}
                      accessibilityLabel="Toggle offline mode"
                      trackColor={{ false: '#767577', true: theme.palette.primary }}
                    />
                  </View>

                  <TouchableOpacity
                    onPress={handleThemeCycle}
                    className="py-2 px-4 rounded-lg active:bg-dsElevated"
                    accessibilityLabel="Switch application theme"
                    accessibilityRole="button"
                  >
                    <Text className="text-dsPrimary font-medium text-sm">
                      Switch to {themeName === 'dark' ? 'Light' : 'Dark'} Mode
                    </Text>
                  </TouchableOpacity>
                </View>
              </Animated.View>
            ) : (
              <View className="items-center">
                <ActivityIndicator
                  size="large"
                  color={theme.palette.primary}
                  accessibilityElementsHidden
                />
                <Text className="text-dsText mt-5 text-base font-semibold">
                  Unlocking your vault...
                </Text>
                <Text className="text-dsTextMuted mt-1.5 text-sm text-center">
                  Preparing receipts & return timers
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </SafeAreaProvider>
  );
}