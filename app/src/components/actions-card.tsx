import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { addToCalendar } from '@/lib/add-to-calendar';
import {
  addEvent, decide, markSeen, retry, stage, learnedContacts, loadContacts, loadProposed, parseRecipients, phoneStep, preview, recipientLine,
  rememberContacts, sendEmail, type ProposedAction,
} from '@/lib/actions';
import { useAuth } from '@/lib/auth';

const KIND_LABEL: Record<string, string> = {
  email: 'EMAIL', message: 'MESSAGE', calendar: 'CALENDAR', task: 'TASK', computer: 'ON YOUR LAPTOP', other: 'FOR YOUR AGENT',
};

type Note = { text: string; tone: 'ok' | 'ask' };

/**
 * "Hey Dot, …" requests waiting for a tap, like a draft in any assistant: read it, fix it, approve it.
 * Email goes from the owner's Gmail and meetings onto their Google Calendar (once Google is connected);
 * otherwise the phone's own mail or calendar screen opens, filled in. Laptop work goes to their agents.
 * Nothing leaves without the owner's tap.
 */
export function ActionsCard({ only }: { only?: string[] } = {}) {
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [to, setTo] = useState<Record<string, string>>({}); // editable To / With line
  const [body, setBody] = useState<Record<string, string>>({}); // editable message
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [needsGoogle, setNeedsGoogle] = useState<string | null>(null);
  const { session, connectGoogle } = useAuth();
  const ownEmail = session?.user.email;

  useFocusEffect(
    useCallback(() => {
      Promise.all([loadProposed(), loadContacts().catch(() => ({}))])
        .then(([all, contacts]) => {
          const list = only ? all.filter((a) => only.includes(a.id)) : all;
          setActions(list);
          setTo(Object.fromEntries(list.map((a) => [a.id, recipientLine(a, contacts, a.kind === 'email' ? ownEmail : null)])));
          setBody(Object.fromEntries(list.map((a) => [a.id, a.draft?.body ?? ''])));
        })
        .catch(() => setActions([]));
    }, [ownEmail, only]),
  );

  // Laptop work finishes on its own: check back while anything is running.
  const running = actions.some((a) => a.status === 'approved');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      loadProposed().then((fresh) => setActions((all) => all.map((a) => fresh.find((f) => f.id === a.id) ?? a))).catch(() => {});
    }, 15_000);
    return () => clearInterval(t);
  }, [running]);

  if (!actions.length) return null;

  const note = (id: string, n: Note | null) => setNotes((all) => {
    const next = { ...all };
    if (n) next[id] = n;
    else delete next[id];
    return next;
  });
  /** Show the result on the card for a moment, then let it go. */
  const finish = (id: string, text: string) => {
    note(id, { text, tone: 'ok' });
    setTimeout(() => setActions((all) => all.filter((a) => a.id !== id)), 1800);
  };

  async function viaPhone(a: ProposedAction, emails: string[]) {
    const step = phoneStep({ ...a, draft: { ...a.draft, to: emails.length ? emails : a.draft?.to, body: body[a.id] ?? a.draft?.body } });
    if (step.type === 'url') await Linking.openURL(step.url);
    else if (step.type === 'share') await Share.share({ message: step.text });
    else if (step.type === 'calendar') await addToCalendar(step.title, step.when, step.notes, a.draft?.minutes);
    // Agent work stays 'approved' until an agent reports back; phone steps are done once opened.
    await decide(a.id, step.type === 'agent' ? 'approved' : 'done');
    finish(a.id, step.type === 'agent' ? 'Sent to your agent. Claude Code or Codex picks it up through Dot.' : 'Opened on your phone');
  }

  async function approve(a: ProposedAction, { phone = false } = {}) {
    setBusy(a.id);
    note(a.id, null);
    try {
      const { emails, complete } = parseRecipients(to[a.id] ?? '');
      if (!phone && a.kind === 'email') {
        if (!complete) {
          note(a.id, { text: emails.length ? 'Some names have no email yet. Add their address.' : 'Who should get it? Add an email address.', tone: 'ask' });
          return;
        }
        const r = await sendEmail(a.id, emails, body[a.id]);
        if (r === 'not_connected') return setNeedsGoogle(a.id);
        if (session) rememberContacts(session.user.id, learnedContacts(a.draft, emails)).catch(() => {});
        return finish(a.id, `Sent from your Gmail to ${emails.join(', ')}`);
      }
      if (!phone && a.kind === 'calendar') {
        if (!a.draft?.when) {
          note(a.id, { text: 'Dot did not hear a time. Use your phone calendar to pick one.', tone: 'ask' });
          return viaPhone(a, emails);
        }
        if (to[a.id]?.trim() && !complete) {
          note(a.id, { text: 'Some guests have no email yet. Add their address, or clear the line.', tone: 'ask' });
          return;
        }
        const r = await addEvent(a.id, emails);
        if (r === 'not_connected') return setNeedsGoogle(a.id);
        if (session) rememberContacts(session.user.id, learnedContacts(a.draft, emails)).catch(() => {});
        return finish(a.id, emails.length ? `On your calendar. Invites sent to ${emails.join(', ')}` : 'On your Google Calendar');
      }
      await viaPhone(a, emails);
    } catch (e) {
      note(a.id, { text: e instanceof Error ? e.message : String(e), tone: 'ask' });
    } finally {
      setBusy(null);
    }
  }

  async function dismiss(a: ProposedAction) {
    setBusy(a.id);
    try {
      await decide(a.id, 'dismissed');
      setActions((all) => all.filter((x) => x.id !== a.id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Glass strong radius={24} style={s.card}>
      <Text style={s.label}>DOT</Text>
      {actions.map((a, i) => {
        const more = a.kind === 'email' || a.kind === 'message' ? '' : preview(a);
        const n = notes[a.id];
        const field = a.kind === 'email' ? 'To' : a.kind === 'calendar' ? 'With' : null;
        const done = n?.tone === 'ok';
        const st = stage(a);
        if (st !== 'decide') {
          return (
            <View key={a.id} style={[s.item, i > 0 && s.divider]}>
              <Text style={s.kind}>{KIND_LABEL[a.kind] ?? 'REQUEST'}</Text>
              <Text style={s.title}>{a.title}</Text>
              {st === 'working' ? (
                <View style={s.workingRow}>
                  <ActivityIndicator color={W.accent} size="small" />
                  <Text style={s.preview}>{a.result || 'Waiting for your laptop. Start the Dot helper, or ask Claude Code to “check Dot”.'}</Text>
                </View>
              ) : (
                <Text style={[s.note, st === 'failed' ? s.noteAsk : s.noteOk]}>{st === 'finished' ? '✓ ' : ''}{a.result || 'Done.'}</Text>
              )}
              {st !== 'working' && (
                <View style={s.row}>
                  {st === 'failed' && (
                    <Pressable accessibilityRole="button" onPress={() => retry(a.id).then(() => setActions((all) => all.map((x) => x.id === a.id ? { ...x, status: 'approved', result: null } : x)))} style={[s.btn, s.approve]}>
                      <Text style={s.approveText}>Try again</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" onPress={() => { markSeen(a.id); setActions((all) => all.filter((x) => x.id !== a.id)); }} style={s.btn}>
                    <Text style={s.dismissText}>OK</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        }
        return (
          <View key={a.id} style={[s.item, i > 0 && s.divider]}>
            <Text style={s.kind}>{KIND_LABEL[a.kind] ?? 'REQUEST'}</Text>
            <Text style={s.title}>{a.title}</Text>
            <Text style={s.said}>“{a.said}”</Text>
            {!!field && !done && (
              <View style={s.fieldRow}>
                <Text style={s.fieldLabel}>{field}</Text>
                <TextInput
                  value={to[a.id] ?? ''}
                  onChangeText={(v) => setTo((all) => ({ ...all, [a.id]: v }))}
                  placeholder={a.kind === 'email' ? 'name@email.com' : 'Guests’ emails (optional)'}
                  placeholderTextColor={W.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  style={s.fieldInput}
                />
              </View>
            )}
            {(a.kind === 'email' || a.kind === 'message') && !done && (
              <TextInput
                value={body[a.id] ?? ''}
                onChangeText={(v) => setBody((all) => ({ ...all, [a.id]: v }))}
                multiline
                style={s.body}
                accessibilityLabel="Message"
              />
            )}
            {!!more && <Text style={s.preview} numberOfLines={4}>{more}</Text>}
            {!!n && <Text style={[s.note, done ? s.noteOk : s.noteAsk]}>{done ? '✓ ' : ''}{n.text}</Text>}
            {needsGoogle === a.id && !done && (
              <View style={s.connect}>
                <Text style={s.connectText}>
                  Connect Google once and Dot sends emails and invites for you. It only ever acts when you tap Approve.
                </Text>
                <View style={s.row}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => connectGoogle().then(() => setNeedsGoogle(null)).catch(() => {})}
                    style={[s.btn, s.approve]}>
                    <Text style={s.approveText}>Connect Google</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => { setNeedsGoogle(null); approve(a, { phone: true }); }} style={s.btn}>
                    <Text style={s.dismissText}>Use phone app</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {!done && needsGoogle !== a.id && (
              <View style={s.row}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy === a.id}
                  onPress={() => approve(a)}
                  style={[s.btn, s.approve, busy === a.id && s.dim]}>
                  {busy === a.id ? <ActivityIndicator color={W.onAccent} size="small" /> : (
                    <Text style={s.approveText}>{a.kind === 'email' ? 'Send' : a.kind === 'calendar' ? 'Add' : 'Approve'}</Text>
                  )}
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy === a.id} onPress={() => dismiss(a)} style={s.btn}>
                  <Text style={s.dismissText}>Dismiss</Text>
                </Pressable>
              </View>
            )}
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
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: W.line, paddingTop: 16 },
  kind: { color: W.accent, fontFamily: W.mono, fontSize: 10, letterSpacing: 1.5 },
  title: { color: W.text, fontSize: 17, fontWeight: '600' },
  said: { color: W.muted, fontSize: 13, fontStyle: 'italic' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: W.muted },
  fieldLabel: { color: W.muted, fontSize: 14, width: 34 },
  fieldInput: { flex: 1, color: W.text, fontSize: 15, paddingVertical: 6 },
  body: {
    color: W.text, fontSize: 15, lineHeight: 21, backgroundColor: W.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth,
    borderColor: W.line, padding: 12, minHeight: 64, textAlignVertical: 'top',
  },
  preview: { color: W.text, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  workingRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  note: { fontSize: 14, lineHeight: 20 },
  noteOk: { color: W.char },
  noteAsk: { color: W.danger },
  connect: { gap: 8, backgroundColor: W.glow, borderRadius: 16, padding: 12 },
  connectText: { color: W.char, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, minWidth: 84, alignItems: 'center' },
  approve: { backgroundColor: W.accent },
  approveText: { color: W.onAccent, fontWeight: '600', fontSize: 15 },
  dismissText: { color: W.muted, fontWeight: '500', fontSize: 15 },
  dim: { opacity: 0.6 },
});
