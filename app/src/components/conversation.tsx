import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { W } from '@/constants/weare';
import type { DaySegment, Line } from '@/lib/timeline';

const SCENE_LABEL: Record<string, string> = {
  lecture: 'Lecture', conversation: 'Conversation', meeting: 'Meeting', call: 'Call',
  media: 'Video / audio', alone: 'Thinking aloud',
};

/** "LECTURE · CLASSROOM" — where and what kind of moment this was. */
export function sceneLabel(seg: DaySegment): string | null {
  if (!seg.scene) return null;
  const kind = SCENE_LABEL[seg.scene.kind];
  const parts = [kind, seg.scene.place].filter(Boolean);
  return parts.length ? parts.join(' · ').toUpperCase() : null;
}

/** Side conversations, kept apart from the main summary (e.g. friends whispering during a lecture). */
export function SideTalk({ seg }: { seg: DaySegment }) {
  const side = (seg.threads ?? []).filter((t) => !t.main && t.summary);
  if (!side.length) return null;
  return (
    <View style={s.side}>
      {side.map((t) => (
        <View key={t.id} style={s.sideRow}>
          <Text style={s.sideMark}>↳</Text>
          <Text style={s.sideText}>
            <Text style={s.sideTitle}>{t.title}</Text>
            {`  ${t.summary}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

// Warm, distinct name colours (no purple/blue, per the brand).
const VOICES = ['#E0561B', '#B8860B', '#C2410C', '#7A5C3E', '#D7261A', '#A16207'];

/** The server labels the owner's own lines "Me" once they have recorded a voice sample. */
const isMe = (speaker: string) => speaker.trim().toLowerCase() === 'me';

/** "Show conversation": the full script as speaker bubbles, like a chat. */
export function Conversation({ seg }: { seg: DaySegment }) {
  const [open, setOpen] = useState(false);
  const lines = seg.speaker_labels ?? [];
  if (!lines.length) return null;

  const speakers = [...new Set(lines.map((l) => l.speaker))];
  const color = (name: string) => VOICES[speakers.indexOf(name) % VOICES.length];
  const mainId = seg.threads?.find((t) => t.main)?.id ?? 0;
  const threadTitle = (id: number) => seg.threads?.find((t) => t.id === id)?.title;

  // Group back-to-back lines from the same speaker in the same thread into one bubble.
  const groups: { first: Line; texts: string[] }[] = [];
  for (const l of lines) {
    const last = groups[groups.length - 1];
    if (last && last.first.speaker === l.speaker && last.first.thread === l.thread && last.first.to === l.to) last.texts.push(l.text);
    else groups.push({ first: l, texts: [l.text] });
  }

  return (
    <View>
      <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} accessibilityRole="button" style={s.toggle}>
        <Text style={s.toggleText}>
          {open ? 'Hide conversation' : `Show conversation · ${speakers.length} ${speakers.length === 1 ? 'voice' : 'voices'}`}
        </Text>
      </Pressable>
      {open && (
        <View style={s.lines}>
          {groups.map(({ first, texts }, i) => {
            const side = first.thread !== mainId;
            const me = isMe(first.speaker);
            return (
              <View key={i} style={[s.bubbleRow, side && s.sideBubbleRow, me && s.meRow]}>
                <Text style={[s.who, me && s.meWho]}>
                  <Text style={[s.speaker, { color: me ? W.accent : color(first.speaker) }]}>{me ? 'You' : first.speaker}</Text>
                  {first.to && first.to !== 'unknown' ? <Text style={s.to}>{`  → ${first.to}`}</Text> : null}
                  {side ? <Text style={s.to}>{`  · ${threadTitle(first.thread) ?? 'side talk'}`}</Text> : null}
                  {first.at ? <Text style={s.at}>{`  ${first.at}`}</Text> : null}
                </Text>
                <View style={[s.bubble, side && s.sideBubble, me && s.meBubble]}>
                  <Text style={s.bubbleText}>{texts.join(' ')}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  side: { gap: 6 },
  sideRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  sideMark: { color: W.muted, fontSize: 13, lineHeight: 20 },
  sideText: { flex: 1, color: W.muted, fontSize: 13, lineHeight: 20 },
  sideTitle: { color: W.text, fontWeight: '500' },

  toggle: { alignSelf: 'flex-start', paddingVertical: 2 },
  toggleText: { color: W.accent, fontSize: 13, fontWeight: '500' },
  lines: { gap: 10, marginTop: 4 },
  bubbleRow: { gap: 4, maxWidth: '92%' },
  sideBubbleRow: { marginLeft: 18, opacity: 0.8 },
  who: { fontSize: 11 },
  speaker: { fontWeight: '600', fontSize: 12 },
  to: { color: W.muted, fontSize: 11 },
  at: { color: W.muted, fontFamily: W.mono, fontSize: 10 },
  bubble: {
    alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.6)', borderWidth: 1, borderColor: W.line,
    borderRadius: 16, borderTopLeftRadius: 4, paddingVertical: 8, paddingHorizontal: 12,
  },
  // Your own lines sit on the right, like your messages in a chat.
  meRow: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  meWho: { textAlign: 'right' },
  meBubble: { alignSelf: 'flex-end', backgroundColor: W.glow, borderColor: 'transparent', borderTopLeftRadius: 16, borderTopRightRadius: 4 },
  sideBubble: { backgroundColor: 'transparent', borderStyle: 'dashed' },
  bubbleText: { color: W.text, fontSize: 14, lineHeight: 20 },
});
