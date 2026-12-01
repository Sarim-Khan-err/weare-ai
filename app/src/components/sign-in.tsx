import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { W } from '@/constants/weare';
import { useAuth } from '@/lib/auth';

export function SignIn() {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPress() {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.root}>
      <View style={s.center}>
        <View style={s.orb}>
          <View style={s.core} />
        </View>
        <Text style={s.brand}>weare</Text>
        <Text style={s.tag}>Your day, remembered.</Text>
      </View>

      <View style={s.bottom}>
        {error && <Text style={s.error}>{error}</Text>}
        <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [s.button, pressed && s.pressed]}>
          {busy ? <ActivityIndicator color={W.bg} /> : <Text style={s.buttonText}>Continue with Google</Text>}
        </Pressable>
        <Text style={s.note}>Audio is deleted after it is transcribed. Only text is kept.</Text>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  orb: {
    width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: W.line,
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  core: { width: 12, height: 12, borderRadius: 6, backgroundColor: W.accent },
  brand: { color: W.text, fontSize: 32, fontWeight: '200', letterSpacing: 4 },
  tag: { color: W.muted, fontSize: 14 },
  bottom: { paddingBottom: 48, gap: 14 },
  button: { backgroundColor: W.text, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  pressed: { opacity: 0.8 },
  buttonText: { color: W.bg, fontSize: 16, fontWeight: '500' },
  note: { color: W.muted, fontSize: 12, textAlign: 'center' },
  error: { color: '#E5484D', fontSize: 13, textAlign: 'center' },
});
