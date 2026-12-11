import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { useAuth } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { supabase } from '@/lib/supabase';

/** Google (Gmail + Calendar): what lets Dot send approved emails and invites. */
export function ConnectionsCard() {
  const { connectGoogle } = useAuth();
  const [status, setStatus] = useState<{ gmail: boolean; calendar: boolean } | null>(null);
  const connected = status ? status.gmail || status.calendar : null;

  const check = useCallback(() => {
    supabase.functions.invoke('google-status').then(
      ({ data }) => setStatus({ gmail: !!data?.gmail, calendar: !!data?.calendar }),
      () => setStatus({ gmail: false, calendar: false }),
    );
  }, []);
  useFocusEffect(check);

  const disconnect = () =>
    confirmDestructive('Disconnect Google?', 'Dot will open your mail and calendar apps instead of sending for you.', 'Disconnect', async () => {
      await supabase.rpc('disconnect_google');
      setStatus({ gmail: false, calendar: false });
    });

  return (
    <Glass strong radius={24} style={s.card}>
      <View style={s.row}>
        <View style={s.flex}>
          <Text style={s.title}>Google</Text>
          <Text style={s.sub}>
            {status?.gmail && status.calendar ? 'Connected. Approved emails go from your Gmail; meetings go on your Google Calendar.'
              : status?.gmail ? 'Gmail is connected. Tap Reconnect once to let Dot add meetings to your Google Calendar too.'
              : status?.calendar ? 'Calendar is connected. Tap Reconnect once to let Dot send emails from your Gmail too.'
              : 'Connect to send approved emails from Gmail and add meetings to Google Calendar.'}
          </Text>
        </View>
        {connected !== null && (
          <View style={[s.dot, connected ? s.dotOn : s.dotOff]} />
        )}
      </View>
      <View style={s.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => connectGoogle().then(check).catch(() => {})}
          style={({ pressed }) => [s.btn, !connected && s.primary, pressed && s.pressed]}>
          <Text style={connected ? s.btnText : s.primaryText}>{connected ? 'Reconnect' : 'Connect Google'}</Text>
        </Pressable>
        {connected && (
          <Pressable accessibilityRole="button" onPress={disconnect} style={({ pressed }) => [s.btn, pressed && s.pressed]}>
            <Text style={s.mutedText}>Disconnect</Text>
          </Pressable>
        )}
      </View>
    </Glass>
  );
}

const s = StyleSheet.create({
  card: { padding: 20, gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  flex: { flex: 1, gap: 4 },
  title: { color: W.text, fontSize: 17 },
  sub: { color: W.muted, fontSize: 14, lineHeight: 20 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7 },
  dotOn: { backgroundColor: W.accent },
  dotOff: { backgroundColor: W.line },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { borderRadius: 999, borderWidth: 1, borderColor: W.line, paddingVertical: 9, paddingHorizontal: 16 },
  primary: { backgroundColor: W.accent, borderColor: W.accent },
  primaryText: { color: W.onAccent, fontWeight: '600', fontSize: 15 },
  btnText: { color: W.text, fontSize: 15 },
  mutedText: { color: W.muted, fontSize: 15 },
  pressed: { opacity: 0.85 },
});
