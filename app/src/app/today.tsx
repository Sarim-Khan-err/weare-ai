import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawerLabel, DrawerRow, drawerStyles, MenuGlyph, SideDrawer } from '@/components/side-drawer';
import { W } from '@/constants/weare';
import { dayLabel } from '@/lib/dates';
import { generateDigest, loadDigest } from '@/lib/digest';
import { mergePeople } from '@/lib/names';
import { processSegment } from '@/lib/segments';
import {
  dayKey,
  listDays,
  loadDay,
  setDone,
  type DayEntry,
  type DaySegment,
  type Memory,
} from '@/lib/timeline';

export default function Today() {
  const [day, setDay] = useState(() => new Date());
  const [segments, setSegments] = useState<DaySegment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isToday = dayKey(day) === dayKey(new Date());

  const refresh = useCallback(async () => {
    try {
      setSegments(await loadDay(day));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your day.');
    }
  }, [day]);

  // Days sidebar (same pattern as chats in Ask).
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [days, setDays] = useState<DayEntry[]>([]);
  const [daysError, setDaysError] = useState<string | null>(null);
  const openDrawer = async () => {
    setDrawerOpen(true);
    setDaysError(null);
    try {
      setDays(await listDays());
    } catch (e) {
      setDaysError(e instanceof Error ? e.message : 'Could not load your days.');
    }
  };
  const pickDay = (d: Date) => {
    setDrawerOpen(false);
    setSegments([]);
    setDay(d);
  };
  // Always offer Today at the top, even before anything is captured.
  const dayRows: DayEntry[] =
    days[0]?.key === dayKey(new Date()) ? days : [{ key: dayKey(new Date()), date: new Date(), moments: 0 }, ...days];

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Segments never processed (app closed, offline) or that failed: retry once per app session.
  // The server claims a segment atomically, so overlapping retries can't duplicate work.
  const kicked = useRef(new Set<string>());
  useEffect(() => {
    for (const seg of segments) {
      if ((seg.status === 'uploaded' || seg.status === 'failed') && !kicked.current.has(seg.id)) {
        kicked.current.add(seg.id);
        processSegment(seg.id).catch(() => {}).finally(refresh);
      }
    }
  }, [segments, refresh]);

  // While anything is still being processed, check back every few seconds.
  const pending = segments.some((s) => s.status !== 'extracted' && s.status !== 'failed');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  const retry = async (id: string) => {
    kicked.current.add(id);
    setSegments((all) => all.map((x) => (x.id === id ? { ...x, status: 'transcribing' } : x)));
    await processSegment(id).catch(() => {});
    refresh();
  };

  // Tick/untick instantly, save in the background, roll back if the save fails.
  const patchDone = (id: string, done: boolean) =>
    setSegments((all) =>
      all.map((seg) => ({ ...seg, memories: seg.memories.map((m) => (m.id === id ? { ...m, done } : m)) })),
    );
  const toggle = (id: string, done: boolean) => {
    patchDone(id, done);
    setDone(id, done).catch(() => patchDone(id, !done));
  };

  const memories = segments.flatMap((s) => s.memories);
  const todo = memories.filter((m) => (m.kind === 'task' || m.kind === 'event') && !m.done).length;
  const people = mergePeople(memories.filter((m) => m.kind === 'person')).length;

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <Pressable onPress={openDrawer} hitSlop={10} accessibilityLabel="Previous days" style={s.iconBtn}>
          <MenuGlyph />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={W.muted}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }>
        <View style={s.column}>
          <Text style={s.date}>
            {day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}
          </Text>
          <Text style={s.title}>{dayLabel(day)}</Text>

          <View style={s.stats}>
            <Stat value={segments.length} label="moments" />
            <Stat value={todo} label="to do" />
            <Stat value={people} label="people" />
          </View>

          {error && <Text style={s.error}>{error}</Text>}

          <DaySummary
            key={dayKey(day)}
            day={day}
            isToday={isToday}
            ready={segments.some((x) => x.status === 'extracted')}
            stillProcessing={pending}
          />

          {!error && segments.length === 0 && (
            <Text style={s.empty}>
              {isToday ? 'Nothing captured yet. Your moments will gather here through the day.' : 'Nothing was captured on this day.'}
            </Text>
          )}

          {segments.map((seg) => (
            <Moment key={seg.id} seg={seg} onRetry={() => retry(seg.id)} onToggle={toggle} />
          ))}
        </View>
      </ScrollView>

      <SideDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <DrawerLabel>Days</DrawerLabel>
        <ScrollView contentContainerStyle={drawerStyles.list}>
          {daysError && <Text style={drawerStyles.error}>{daysError}</Text>}
          {dayRows.map((d) => (
            <DrawerRow
              key={d.key}
              label={dayLabel(d.date)}
              active={d.key === dayKey(day)}
              onPress={() => pickDay(d.date)}
              trailing={<Text style={drawerStyles.muted}>{d.moments}</Text>}
            />
          ))}
        </ScrollView>
      </SideDrawer>
    </SafeAreaView>
  );
}

/**
 * The day in a few sentences, at the top of the timeline.
 * Past days are summarised automatically the first time they're opened (then saved);
 * today is still happening, so it's on demand with "Summarize my day" / "Update".
 */
function DaySummary({
  day,
  isToday,
  ready,
  stillProcessing,
}: {
  day: Date;
  isToday: boolean;
  ready: boolean;
  stillProcessing: boolean;
}) {
  const [summary, setSummary] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [writing, setWriting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const autoTried = useRef(false);

  const write = useCallback(async () => {
    setWriting(true);
    setFailed(null);
    try {
      setSummary(await generateDigest(day));
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Could not write the summary.');
    } finally {
      setWriting(false);
    }
  }, [day]);

  useEffect(() => {
    let alive = true;
    loadDigest(day)
      .then((saved) => alive && setSummary(saved))
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [day]);

  // Past day with moments but no saved summary yet: write it once, automatically.
  useEffect(() => {
    if (!isToday && loaded && !summary && ready && !stillProcessing && !autoTried.current) {
      autoTried.current = true;
      void write();
    }
  }, [isToday, loaded, summary, ready, stillProcessing, write]);

  if (!ready || !loaded) return null;

  if (writing && !summary) {
    return (
      <View style={s.summaryCard}>
        <Text style={s.summaryLabel}>THE DAY</Text>
        <Text style={s.processing}>Writing your day…</Text>
      </View>
    );
  }

  if (!summary) {
    return (
      <View style={s.summaryCard}>
        {failed && <Text style={s.error}>{failed}</Text>}
        <Pressable onPress={write} disabled={writing} style={({ pressed }) => [s.summaryButton, pressed && s.pressed]}>
          <Text style={s.summaryButtonText}>{isToday ? 'Summarize my day' : 'Summarize this day'}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={s.summaryCard}>
      <View style={s.summaryHead}>
        <Text style={s.summaryLabel}>THE DAY</Text>
        {isToday && (
          <Pressable onPress={write} disabled={writing} hitSlop={8} accessibilityLabel="Update summary">
            <Text style={s.summaryAction}>{writing ? 'Updating…' : 'Update'}</Text>
          </Pressable>
        )}
      </View>
      <Text style={s.summaryText}>{summary}</Text>
      {failed && <Text style={s.error}>{failed}</Text>}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function Moment({
  seg,
  onRetry,
  onToggle,
}: {
  seg: DaySegment;
  onRetry: () => void;
  onToggle: (memoryId: string, done: boolean) => void;
}) {
  const time = new Date(seg.started_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const by = (k: Memory['kind']) => seg.memories.filter((m) => m.kind === k);
  const todos = [...by('task'), ...by('event')];
  const ideas = by('idea');
  const people = mergePeople(by('person'));
  const topic = by('topic')[0];

  return (
    <View style={s.moment}>
      <View style={s.metaRow}>
        <View style={[s.dot, seg.status === 'failed' && s.dotFailed]} />
        <Text style={s.time}>{time}</Text>
        {topic && <Text style={s.topic}>{topic.title.toUpperCase()}</Text>}
      </View>

      <View style={s.card}>
        {seg.status === 'extracted' ? (
          <>
            <Text style={s.summary}>{seg.summary || seg.transcript || 'Nothing worth remembering.'}</Text>

            {todos.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => onToggle(m.id, !m.done)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: m.done }}
                hitSlop={6}
                style={s.line}>
                <View style={[s.checkbox, m.done && s.checkboxOn]}>
                  {m.done && <Text style={s.check}>✓</Text>}
                </View>
                <Text style={[s.lineText, m.done && s.lineDone]}>{m.title}</Text>
                {m.due_at && (
                  <Text style={s.due}>
                    {new Date(m.due_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                  </Text>
                )}
              </Pressable>
            ))}

            {ideas.map((m) => (
              <View key={m.id} style={s.line}>
                <Text style={s.ideaMark}>✦</Text>
                <Text style={s.lineText}>{m.title}</Text>
              </View>
            ))}

            {people.length > 0 && (
              <View style={s.people}>
                {people.map((p) => (
                  <View key={p.id} style={s.person}>
                    <View style={s.avatar}>
                      <Text style={s.avatarText}>{p.title.trim()[0]?.toUpperCase()}</Text>
                    </View>
                    <Text style={s.said}>
                      <Text style={s.name}>{p.title}</Text>
                      {p.details ? <Text style={s.saidText}>{`  ${p.details}`}</Text> : null}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        ) : seg.status === 'failed' ? (
          <Pressable onPress={onRetry}>
            <Text style={s.error}>Couldn’t understand this moment.</Text>
            <Text style={s.retry}>TAP TO RETRY</Text>
          </Pressable>
        ) : (
          <Text style={s.processing}>{seg.status === 'transcribed' ? 'Understanding…' : 'Listening back…'}</Text>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg },
  header: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 120, alignItems: 'center' },
  column: { width: '100%', maxWidth: 620 },

  date: { color: W.accent, fontFamily: W.mono, fontSize: 11, letterSpacing: 2 },
  title: { color: W.text, fontSize: 32, fontWeight: '200', marginTop: 4 },
  stats: { flexDirection: 'row', gap: 28, marginTop: 18, marginBottom: 32 },
  stat: { gap: 2 },
  statValue: { color: W.text, fontSize: 22, fontWeight: '300' },
  statLabel: { color: W.muted, fontFamily: W.mono, fontSize: 10, letterSpacing: 1 },
  empty: { color: W.muted, fontSize: 14, lineHeight: 21 },

  moment: { marginBottom: 28 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: W.accent },
  dotFailed: { backgroundColor: '#E5484D' },
  time: { color: W.muted, fontFamily: W.mono, fontSize: 11 },
  topic: {
    color: W.muted, fontFamily: W.mono, fontSize: 9, letterSpacing: 1,
    borderWidth: 1, borderColor: W.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },

  card: { backgroundColor: W.surface, borderRadius: 18, padding: 18, gap: 12 },
  summary: { color: W.text, fontSize: 17, lineHeight: 25, fontWeight: '300' },

  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineText: { color: W.text, fontSize: 14, flex: 1, lineHeight: 20 },
  checkbox: {
    width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: W.muted,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: W.accent, borderColor: W.accent },
  check: { color: W.bg, fontSize: 12, fontWeight: '700', lineHeight: 14 },
  lineDone: { color: W.muted, textDecorationLine: 'line-through' },
  due: { color: W.accent, fontFamily: W.mono, fontSize: 11 },
  ideaMark: { color: W.accent, fontSize: 13, width: 16, textAlign: 'center' },

  people: { gap: 10, marginTop: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: W.line },
  person: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: W.line,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: W.text, fontSize: 11, fontWeight: '500' },
  said: { flex: 1, lineHeight: 22 },
  name: { color: W.text, fontSize: 14, fontWeight: '500' },
  saidText: { color: W.muted, fontSize: 14 },

  summaryCard: { borderWidth: 1, borderColor: W.line, borderRadius: 18, padding: 18, gap: 10, marginBottom: 28 },
  summaryHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { color: W.accent, fontFamily: W.mono, fontSize: 10, letterSpacing: 1.5 },
  summaryAction: { color: W.muted, fontSize: 12 },
  summaryText: { color: W.text, fontSize: 16, lineHeight: 25, fontWeight: '300' },
  summaryButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: W.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  summaryButtonText: { color: W.text, fontSize: 13 },
  pressed: { opacity: 0.6 },
  processing: { color: W.muted, fontSize: 14, fontStyle: 'italic' },
  error: { color: '#E5484D', fontSize: 14 },
  retry: { color: W.accent, fontFamily: W.mono, fontSize: 10, letterSpacing: 1, marginTop: 6 },
});
