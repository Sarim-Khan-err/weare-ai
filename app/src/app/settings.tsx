import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { W } from '@/constants/weare';
import { useAuth } from '@/lib/auth';
import { CAPTURE_MODES, useCaptureMode } from '@/lib/capture-mode';
import { isSupabaseConfigured } from '@/lib/supabase';

export default function Settings() {
  const { mode, setMode } = useCaptureMode();
  const { session, signOut } = useAuth();

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.title}>Settings</Text>

        <Text style={s.section}>CAPTURE</Text>
        {CAPTURE_MODES.map((m) => {
          const on = m.id === mode;
          return (
            <Pressable key={m.id} onPress={() => setMode(m.id)} style={[s.card, on && s.cardOn]}>
              <View style={s.row}>
                <Text style={s.cardTitle}>{m.title}</Text>
                <View style={[s.dot, on && s.dotOn]} />
              </View>
              <Text style={s.hint}>{m.hint}</Text>
              <Text style={s.battery}>{m.battery}</Text>
            </Pressable>
          );
        })}

        <Text style={s.section}>ACCOUNT</Text>
        <View style={s.card}>
          <Text style={s.cardTitle}>{session?.user.email ?? 'Not signed in'}</Text>
          <Text style={s.hint}>{isSupabaseConfigured ? 'Synced to your private memory.' : 'Backend not configured. Add app/.env.'}</Text>
        </View>
        <Pressable onPress={() => confirmSignOut(signOut)} style={s.card}>
          <Text style={[s.cardTitle, { color: '#E5484D' }]}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Standard confirm-before-sign-out. Alert is a no-op on web, so use the browser's confirm there. */
function confirmSignOut(signOut: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm('Sign out of Weare?')) signOut();
    return;
  }
  Alert.alert('Sign out?', 'Your memories stay safe in your account.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: signOut },
  ]);
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg },
  content: { padding: 24, paddingBottom: 120, gap: 10 },
  title: { color: W.text, fontSize: 28, fontWeight: '300', marginBottom: 12 },
  section: { color: W.muted, fontFamily: W.mono, fontSize: 11, letterSpacing: 2, marginTop: 16 },
  card: { backgroundColor: W.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: W.surface, gap: 6 },
  cardOn: { borderColor: W.accent },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: W.text, fontSize: 16 },
  hint: { color: W.muted, fontSize: 13, lineHeight: 18 },
  battery: { color: W.muted, fontFamily: W.mono, fontSize: 11 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: W.line },
  dotOn: { backgroundColor: W.accent, borderColor: W.accent },
});
