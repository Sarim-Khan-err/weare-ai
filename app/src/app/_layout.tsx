import { DarkTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { SignIn } from '@/components/sign-in';
import { W } from '@/constants/weare';
import { AuthProvider, useAuth } from '@/lib/auth';
import { CaptureModeProvider } from '@/lib/capture-mode';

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
  if (loading) return <View style={{ flex: 1, backgroundColor: W.bg }} />;
  if (!session) return <SignIn />;
  return (
    <CaptureModeProvider>
      <AppTabs />
    </CaptureModeProvider>
  );
}
