import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { Toaster } from '@/components/toast';
import { UpdateGate, useUpdatePhase } from '@/lib/app-updates';
import { useShareCapture } from '@/lib/capture';
import { getDb } from '@/lib/db';
import { startForegroundScans } from '@/lib/gallery';
import { ThemeProvider, useTheme } from '@/lib/theme';

function Root() {
  const t = useTheme();
  const update = useUpdatePhase();
  useShareCapture();
  useEffect(() => {
    getDb();
  }, []);
  // Not while an update may restart the app.
  useEffect(() => {
    if (update === 'done') return startForegroundScans();
  }, [update]);

  const base = t.dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationTheme value={{ ...base, colors: { ...base.colors, background: t.bg, card: t.card, text: t.text, border: t.line, primary: t.primary } }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.bg },
          headerShadowVisible: false,
          headerTintColor: t.primary,
          headerTitleStyle: { color: t.text, fontSize: 17 * t.scale, fontWeight: '600' },
          headerLargeStyle: { backgroundColor: t.bg },
          headerLargeTitleShadowVisible: false,
          headerLargeTitleStyle: { color: t.text },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: t.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Plik' }} />
        <Stack.Screen name="receipt/[id]" options={{ title: '' }} />
        <Stack.Screen name="scan" options={{ title: 'Scan gallery', presentation: 'modal' }} />
        <Stack.Screen name="groups" options={{ title: 'Folders' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="suggested" options={{ title: '' }} />
        <Stack.Screen name="group-name" options={{ title: 'Folder name', presentation: 'modal' }} />
      </Stack>
      <Toaster />
      <UpdateGate />
    </NavigationTheme>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      {/* First, so a share that launched the app isn't lost. */}
      <ShareIntentProvider>
        <ThemeProvider>
          <Root />
        </ThemeProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}
