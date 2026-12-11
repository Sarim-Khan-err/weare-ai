import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { addToCalendar } from '@/lib/add-to-calendar';
import {
  decide, learnedContacts, loadContacts, loadProposed, parseRecipients, phoneStep, preview, recipientLine,
  rememberContacts, sendEmail, type ProposedAction,
} from '@/lib/actions';
import { useAuth } from '@/lib/auth';

/**
 * "Hey Dot, …" requests waiting for a tap. Approve sends an email from the owner's Gmail (once connected),
 * or runs the step on the phone (a filled email, a share
 * sheet, the new-event screen), or hands it to the owner's agents for laptop work. Nothing is sent
 * without the owner seeing it first.
 */
export function ActionsCard() {
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [to, setTo] = useState<Record<string, string>>({}); // editable To line per email
  const { session, connectGmail } = useAuth();

  useFocusEffect(
    useCallback(() => {
      Promise.all([loadProposed(), loadContacts().catch(() => ({}))])
        .then(([list, contacts]) => {
          setActions(list);
          setTo(Object.fromEntries(list.filter((a) => a.kind === 'email').map((a) => [a.id, recipientLine(a, contacts, session?.user.email)])));
        })
        .catch(() => setActions([]));
    }, [session?.user.email]),
  );

  if (!actions.length) return null;

  const drop = (id: string) => setActions((all) => all.filter((a) => a.id !== id));

  async function approve(a: ProposedAction) {
    setBusy(a.id);
    try {
      if (a.kind === 'email') {
        const { emails, complete } = parseRecipients(to[a.id] ?? '');
        if (complete) {
          const result = await sendEmail(a.id, emails);
          if (result === 'sent') {
            if (session) rememberContacts(session.user.id, learnedContacts(a.draft, emails)).catch(() => {});
            drop(a.id);
            Alert.alert('Sent', `Sent from your Gmail to ${emails.join(', ')}.`);
            return;
          }
          Alert.alert('Connect Gmail to send', 'Dot opened your mail app this time. Connect Gmail and Dot sends it for you on Approve.', [
            { text: 'Not now', style: 'cancel' },
            { text: 'Connect Gmail', onPress: () => connectGmail().catch(() => {}) },
          ]);
        } else if (!emails.length) {
          Alert.alert('Who should get it?', 'Add an email address in the To line.');
          return;
        }
      }
      const step = phoneStep({ ...a, draft: { ...a.draft, to: a.kind === 'email' ? parseRecipients(to[a.id] ?? '').emails : a.draft?.to } });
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
            {a.kind === 'email' && (
              <View style={s.toRow}>
                <Text style={s.toLabel}>To</Text>
                <TextInput
                  value={to[a.id] ?? ''}
                  onChangeText={(v) => setTo((all) => ({ ...all, [a.id]: v }))}
                  placeholder="name@email.com"
                  placeholderTextColor={W.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  style={s.toInput}
                />
              </View>
            )}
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
  toRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: W.muted },
  toLabel: { color: W.muted, fontSize: 14 },
  toInput: { flex: 1, color: W.text, fontSize: 15, paddingVertical: 6 },
  preview: { color: W.text, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999 },
  approve: { backgroundColor: W.accent },
  approveText: { color: '#FFF8F2', fontWeight: '600', fontSize: 15 },
  dismissText: { color: W.muted, fontWeight: '500', fontSize: 15 },
  dim: { opacity: 0.5 },
});
