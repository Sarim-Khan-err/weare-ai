import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { addToCalendar } from '@/lib/add-to-calendar';
import { decide, loadProposed, phoneStep, preview, type ProposedAction } from '@/lib/actions';

/**
 * "Hey Dot, …" requests waiting for a tap. Approve runs the step on the phone (a filled email, a share
 * sheet, the new-event screen), or hands it to the owner's agents for laptop work. Nothing is sent
 * without the owner seeing it first.
 */
export function ActionsCard() {
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadProposed().then(setActions).catch(() => setActions([]));
    }, []),
  );

  if (!actions.length) return null;

  const drop = (id: string) => setActions((all) => all.filter((a) => a.id !== id));

  async function approve(a: ProposedAction) {
    setBusy(a.id);
    try {
      const step = phoneStep(a);
      if (step.type === 'url') await Linking.openURL(step.url);
      else if (step.type === 'share') await Share.share({ message: step.text });
      else if (step.type === 'calendar') await addToCalendar(step.title, step.when, step.notes);
      // Agent work stays 'approved' until an agent reports back; phone steps are done once opened.
      await decide(a.id, step.type === 'agent' ? 'approved' : 'done');
      if (step.type === 'agent') Alert.alert('Sent to your agent', 'Claude Code or Codex will pick this up through Dot.');
      drop(a.id);
    } catch (e) {
      Alert.alert('Could not do that', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function dismiss(a: ProposedAction) {
    setBusy(a.id);
    try {
      await decide(a.id, 'dismissed');
      drop(a.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Glass strong radius={24} style={s.card}>
      <Text style={s.label}>DOT CAN DO</Text>
      {actions.map((a) => {
        const more = preview(a);
        return (
          <View key={a.id} style={s.item}>
            <Text style={s.title}>{a.title}</Text>
            <Text style={s.said}>“{a.said}”</Text>
            {!!more && <Text style={s.preview} numberOfLines={4}>{more}</Text>}
            <View style={s.row}>
              <Pressable
                accessibilityRole="button"
                disabled={busy === a.id}
                onPress={() => approve(a)}
                style={[s.btn, s.approve, busy === a.id && s.dim]}>
                <Text style={s.approveText}>Approve</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy === a.id} onPress={() => dismiss(a)} style={s.btn}>
                <Text style={s.dismissText}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </Glass>
  );
}

const s = StyleSheet.create({
  card: { padding: 20, gap: 16 },
  label: { color: W.muted, fontFamily: W.mono, fontSize: 10, letterSpacing: 2 },
  item: { gap: 6 },
  title: { color: W.text, fontSize: 17, fontWeight: '600' },
  said: { color: W.muted, fontSize: 13, fontStyle: 'italic' },
  preview: { color: W.text, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999 },
  approve: { backgroundColor: W.accent },
  approveText: { color: '#FFF8F2', fontWeight: '600', fontSize: 15 },
  dismissText: { color: W.muted, fontWeight: '500', fontSize: 15 },
  dim: { opacity: 0.5 },
});
