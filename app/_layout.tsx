import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { bootstrapIosRuntime } from '../src/store/runtimeBootstrap';
import { useAppStore } from '../src/store/useAppStore';

export default function RootLayout() {
  const themeMode = useAppStore((s) => s.themeMode);

  useEffect(() => {
    bootstrapIosRuntime();
  }, []);

  return (
    <>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="player" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
}
