import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FireGlow } from '@/components/fire-glow';
import { Glass, GlassScreen } from '@/components/glass';
import { tabBarSpace, W, webTopSpace } from '@/constants/weare';
import { useAuth } from '@/lib/auth';
import { CAPTURE_MODES, useCaptureMode } from '@/lib/capture-mode';

export default function Settings() {
  const { mode, setMode } = useCaptureMode();
  const { session, signOut } = useAuth();
  const email = session?.user.email;

  return (
    <GlassScreen light="corner">
    <SafeAreaView style={[s.root, { paddingTop: webTopSpace }]} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.column}>
          <Text style={s.title}>Settings</Text>

          <Text style={s.section}>LISTENING</Text>
          <View style={s.modes} accessibilityRole="radiogroup">
            {CAPTURE_MODES.map((m) => {
              const on = m.id === mode;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setMode(m.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={({ pressed }) => [s.cardWrap, pressed && s.pressed]}>
                  <Glass strong radius={24} style={s.card}>
                  {on && <FireGlow strength={0.8} />}
                  <View style={s.row}>
                    <Text style={s.cardTitle}>{m.title}</Text>
                    <View style={[s.radio, on && s.radioOn]}>{on && <Text style={s.radioCheck}>✓</Text>}</View>
                  </View>
                  </Glass>
                </Pressable>
              );
            })}
          </View>

          <Text style={s.section}>ACCOUNT</Text>
          <Glass strong radius={24} style={s.card}>
            <View style={s.accountRow}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{(email?.[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={s.flex}>
                <Text style={s.cardTitle} numberOfLines={1}>{email ?? 'Not signed in'}</Text>
              </View>
            </View>
          </Glass>

          <Pressable onPress={() => confirmSignOut(signOut)} style={({ pressed }) => [s.signOut, pressed && s.pressed]}>
            <Text style={s.signOutText}>Sign out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
    </GlassScreen>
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
  root: { flex: 1 },
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  scroll: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: tabBarSpace + 24, alignItems: 'center' },
  column: { width: '100%', maxWidth: 620, gap: 12 },
  title: { color: W.text, fontSize: 36, fontWeight: '200', letterSpacing: -0.5, marginBottom: 8 },
  section: { color: W.muted, fontFamily: W.mono, fontSize: 10, letterSpacing: 2, marginTop: 18 },

  modes: { gap: 12 },
  cardWrap: { borderRadius: 24 },
  card: { padding: 20, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: W.text, fontSize: 17 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: W.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: W.accent, borderColor: W.accent },
  radioCheck: { color: W.onAccent, fontSize: 13, fontWeight: '700' },

  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: W.glow, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: W.accent, fontSize: 18, fontWeight: '600' },
  signOut: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 24, marginTop: 8 },
  signOutText: { color: W.danger, fontSize: 15 },
});
