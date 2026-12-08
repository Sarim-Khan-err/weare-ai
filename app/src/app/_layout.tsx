import { DefaultTheme, ThemeProvider, type Theme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { SignIn } from '@/components/sign-in';
import { W } from '@/constants/weare';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AlwaysOnProvider } from '@/lib/always-on';
import { CaptureModeProvider } from '@/lib/capture-mode';
import { backfillSearchVectors } from '@/lib/maintenance';
import { drainOutbox } from '@/lib/outbox';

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
  }, [userId]);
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
