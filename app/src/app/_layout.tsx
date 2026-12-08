import { DefaultTheme, ThemeProvider, type Theme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { SignIn } from '@/components/sign-in';
import { W } from '@/constants/weare';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AlwaysOnProvider } from '@/lib/always-on';
import { CaptureModeProvider } from '@/lib/capture-mode';
import { backfillSearchVectors } from '@/lib/maintenance';
import { drainOutbox, uploadWhenOnline } from '@/lib/outbox';
import { openTodayOnTap, syncReminders } from '@/lib/reminders';

SplashScreen.preventAutoHideAsync();

// Light, warm theme for navigation chrome (brand/README.md).
const WeareTheme: Theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: W.bg, card: W.bg, text: W.text, border: W.line, primary: W.accent },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={WeareTheme}>
      <StatusBar style="dark" />
      <AnimatedSplashOverlay />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </ThemeProvider>
  );
}

function Gate() {
  const { session, loading } = useAuth();
  const userId = session?.user.id;

  // Background upkeep once per sign-in / app start. Failures are harmless and retried next time.
  useEffect(() => {
    if (!userId) return;
    drainOutbox().catch(() => {}); // recordings kept on the phone while offline
    backfillSearchVectors().catch(() => {});
    syncReminders();
    // Back in front: tasks may have been added, ticked or moved meanwhile (on the web, or by an agent).
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncReminders();
    });
    const stopWatching = uploadWhenOnline();
    return () => {
      sub.remove();
      stopWatching();
    };
  }, [userId]);
  useEffect(() => openTodayOnTap(), []);
  if (loading) return <View style={{ flex: 1, backgroundColor: W.bg }} />;
  if (!session) return <SignIn />;
  return (
    <CaptureModeProvider>
      <AlwaysOnProvider>
        <AppTabs />
      </AlwaysOnProvider>
    </CaptureModeProvider>
  );
}
