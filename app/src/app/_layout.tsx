import { DarkTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { SignIn } from '@/components/sign-in';
import { W } from '@/constants/weare';
import { AuthProvider, useAuth } from '@/lib/auth';
import { CaptureModeProvider } from '@/lib/capture-mode';
import { backfillSearchVectors } from '@/lib/maintenance';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ThemeProvider value={DarkTheme}>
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
    if (userId) backfillSearchVectors().catch(() => {});
  }, [userId]);
  if (loading) return <View style={{ flex: 1, backgroundColor: W.bg }} />;
  if (!session) return <SignIn />;
  return (
    <CaptureModeProvider>
      <AppTabs />
    </CaptureModeProvider>
  );
}
