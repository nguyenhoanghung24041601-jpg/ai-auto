import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { bootstrapIosRuntime } from '../src/store/runtimeBootstrap';
import { useAppStore } from '../src/store/useAppStore';
import { getTheme } from '../src/theme/theme';

export default function RootLayout() {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const barStyle = themeMode === 'dark' ? 'light' : 'dark';

  useEffect(() => {
    bootstrapIosRuntime();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={barStyle} animated />
        <Stack
          screenOptions={{
            headerShown: false,
            statusBarStyle: barStyle,
            contentStyle: { backgroundColor: theme.bg },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="player"
            options={{
              presentation: 'modal',
              statusBarStyle: barStyle,
            }}
          />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
