import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuraOrb } from '@/components/aura-orb';
import { GlassScreen } from '@/components/glass';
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
    <GlassScreen light="center">
    <SafeAreaView style={s.root}>
      <View style={s.center}>
        <AuraOrb size={300} />
        <Text style={s.brand}>weare</Text>
        <Text style={s.tag}>Your day, remembered.</Text>
      </View>

      <View style={s.bottom}>
        {error && <Text style={s.error}>{error}</Text>}
        <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [s.button, pressed && s.pressed]}>
          {busy ? <ActivityIndicator color={W.onAccent} /> : <Text style={s.buttonText}>Continue with Google</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
    </GlassScreen>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  brand: { color: W.text, fontSize: 38, fontWeight: '200', letterSpacing: 6, marginTop: 8 },
  tag: { color: W.muted, fontSize: 16, fontWeight: '300' },
  bottom: { paddingBottom: 48, gap: 14 },
  button: { backgroundColor: W.text, borderRadius: 999, paddingVertical: 18, alignItems: 'center' },
  pressed: { opacity: 0.85 },
  buttonText: { color: W.onAccent, fontSize: 16, fontWeight: '500' },
  error: { color: W.danger, fontSize: 13, textAlign: 'center' },
});
