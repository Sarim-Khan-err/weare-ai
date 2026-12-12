import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Conversation, sceneLabel, SideTalk } from '@/components/conversation';
import { DrawerLabel, DrawerRow, drawerStyles, MenuGlyph, SideDrawer } from '@/components/side-drawer';
import { DotNumber } from '@/components/dot-number';
import { FireGlow } from '@/components/fire-glow';
import { Glass, GlassScreen } from '@/components/glass';
import { tabBarSpace, W, webTopSpace } from '@/constants/weare';
import { dayLabel, dueLabel } from '@/lib/dates';
import { generateDigest, loadDigest } from '@/lib/digest';
import { mergePeople } from '@/lib/names';
import { confirmDestructive } from '@/lib/confirm';
import { processSegment } from '@/lib/segments';
import { syncReminders } from '@/lib/reminders';
import { addToCalendar } from '@/lib/add-to-calendar';
import { momentText } from '@/lib/share-text';
import { dedupeUpcoming, draftPrompt, isEmpty, looseEnds, withWho } from '@/lib/loose-ends';
import { hasVoiceSample } from '@/lib/voice-sample';
import { ActionsCard } from '@/components/actions-card';
import { FactsCard } from '@/components/facts-card';
import {
  dayKey,
  deleteMoment,
  listDays,
  loadDay,
  loadUpcoming,
  moveTasks,
  setDone,
  type UpcomingTask,
  type DayEntry,
  type DaySegment,
  type Memory,
} from '@/lib/timeline';

export default function Today() {
  const [day, setDay] = useState(() => new Date());
  const [segments, setSegments] = useState<DaySegment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<(UpcomingTask & { twins: string[] })[]>([]);
  const isToday = dayKey(day) === dayKey(new Date());

  const refresh = useCallback(async () => {
    try {
      const [segs, next] = await Promise.all([loadDay(day), loadUpcoming()]);
      setSegments(segs);
      setUpcoming(dedupeUpcoming(next));
      setError(null);
      syncReminders(); // tasks may have been added, moved or deleted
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

  // Delete a moment: hide it at once, put it back if the delete fails.
  const remove = (seg: DaySegment) =>
    confirmDestructive(
      'Delete this moment?',
      'Its transcript, tasks, ideas and people will be deleted, and the day summary will be rewritten. This can’t be undone.',
      'Delete',
      () => {
        setSegments((all) => all.filter((x) => x.id !== seg.id));
        deleteMoment(seg.id)
          .catch((e) => setError(e instanceof Error ? `Couldn’t delete: ${e.message}` : 'Couldn’t delete that moment.'))
          .finally(refresh);
      },
    );

  // Tick/untick instantly, save in the background, roll back if the save fails.
  const patchDone = (id: string, done: boolean) => {
    setSegments((all) =>
      all.map((seg) => ({ ...seg, memories: seg.memories.map((m) => (m.id === id ? { ...m, done } : m)) })),
    );
    setUpcoming((all) => all.map((t) => (t.id === id ? { ...t, done } : t)));
  };
  const toggle = (id: string, done: boolean) => {
    patchDone(id, done);
    const twins = upcoming.find((t) => t.id === id)?.twins ?? [];
    Promise.all([id, ...twins].map((x) => setDone(x, done))).then(syncReminders, () => patchDone(id, !done));
  };
  /** Overdue tasks to this evening (or an hour from now, if it's already evening). */
  const moveOverdue = (ids: string[]) => {
    const t = new Date();
    t.setHours(18, 0, 0, 0);
    if (t.getTime() < Date.now() + 30 * 60_000) t.setTime(Date.now() + 60 * 60_000);
    const due = t.toISOString();
    const all = upcoming.filter((u) => ids.includes(u.id)).flatMap((u) => [u.id, ...u.twins]);
    setUpcoming((list) => list.map((u) => (ids.includes(u.id) ? { ...u, due_at: due } : u)));
    moveTasks(all, due).then(syncReminders, () => refresh());
  };

  const memories = segments.flatMap((s) => s.memories);
  const todo = memories.filter((m) => (m.kind === 'task' || m.kind === 'event') && !m.done).length;
  const people = mergePeople(memories.filter((m) => m.kind === 'person')).length;

  return (
    <GlassScreen light="top">
    <SafeAreaView style={[s.root, { paddingTop: webTopSpace }]} edges={['top']}>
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
            <Stat value={todo} label="to do" ask="What do I need to do?" />
            <Stat value={people} label="people" ask="Who did I talk to today, and what about?" />
          </View>

          {error && <Text style={s.error}>{error}</Text>}

          <DaySummary
            key={dayKey(day)}
            day={day}
            isToday={isToday}
            ready={segments.some((x) => x.status === 'extracted')}
            stillProcessing={pending}
          />

          {isToday && <ActionsCard />}

          <LooseEndsCard memories={memories} onToggle={toggle} />

          {isToday && <FactsCard review />}

          {isToday && <Upcoming tasks={upcoming} onToggle={toggle} onMoveOverdue={moveOverdue} />}

          {!error && segments.length === 0 && (
            <Text style={s.empty}>
              {isToday ? 'Nothing yet today.' : 'Nothing on this day.'}
            </Text>
          )}

          {segments.map((seg) => (
            <Moment key={seg.id} seg={seg} onRetry={() => retry(seg.id)} onToggle={toggle} onDelete={() => remove(seg)} />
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
    </GlassScreen>
  );
}

/**
 * The day's loose ends: what you promised, what you're waiting on from others, and what was decided.
 * Everything else stays in the moments below and in Ask.
 */
function LooseEndsCard({ memories, onToggle }: { memories: Memory[]; onToggle: (id: string, done: boolean) => void }) {
  const l = looseEnds(memories);
  if (isEmpty(l)) return null;
  const row = (m: Memory, label: string, checkable: boolean) => (
    <Pressable
      key={m.id}
      disabled={!checkable}
      onPress={() => onToggle(m.id, !m.done)}
      accessibilityRole={checkable ? 'checkbox' : 'text'}
      accessibilityState={checkable ? { checked: m.done } : undefined}
      hitSlop={6}
      style={s.line}>
      {checkable ? <View style={s.checkbox} /> : <Text style={s.due}>•</Text>}
      <Text style={s.lineText}>{label}</Text>
      {m.due_at && <Text style={s.due}>{dueLabel(new Date(m.due_at)).text}</Text>}
    </Pressable>
  );
  return (
    <Glass strong radius={24} style={s.card}>
      <Text style={s.upcomingTitle}>LOOSE ENDS</Text>
      {l.mine.length > 0 && <Text style={s.looseHead}>You promised</Text>}
      {l.mine.map((m) => row(m, withWho(m.title, m.who), true))}
      {l.theirs.length > 0 && <Text style={s.looseHead}>Waiting on</Text>}
      {l.theirs.map((m) => row(m, `${m.who ?? 'Someone'}: ${m.title}`, true))}
      {l.unsure.length > 0 && <Text style={s.looseHead}>Someone said</Text>}
      {l.unsure.map((m) => row(m, withWho(m.title, m.who), true))}
      {l.unsure.length > 0 && <VoiceNudge />}
      {l.decided.length > 0 && <Text style={s.looseHead}>Decided</Text>}
      {l.decided.map((m) => row(m, m.title, false))}
    </Glass>
  );
}

/** Shown when Dot heard promises but couldn't tell which voice was the owner's. */
function VoiceNudge() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    hasVoiceSample().then((has) => setMissing(!has)).catch(() => {});
  }, []);
  if (!missing) return null;
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/settings')} style={s.nudge}>
      <Text style={s.nudgeText}>Record your voice (12 s) so Dot knows which promises are yours →</Text>
    </Pressable>
  );
}

/** Tasks due soon from any day, soonest first, so "by Friday" said on Tuesday isn't lost under Tuesday. */
function Upcoming({
  tasks, onToggle, onMoveOverdue,
}: { tasks: UpcomingTask[]; onToggle: (id: string, done: boolean) => void; onMoveOverdue: (ids: string[]) => void }) {
  const [showAll, setShowAll] = useState(false);
  if (!tasks.length) return null;
  const overdue = tasks.filter((t) => !t.done && dueLabel(new Date(t.due_at)).overdue);
  const next = tasks.filter((t) => !overdue.includes(t));
  const SHOWN = 3;
  const visible = showAll ? overdue : overdue.slice(0, SHOWN);
  const row = (t: UpcomingTask) => {
    const due = dueLabel(new Date(t.due_at));
    return (
      <Pressable
        key={t.id}
        onPress={() => onToggle(t.id, !t.done)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: t.done }}
        hitSlop={6}
        style={s.line}>
        <View style={[s.checkbox, t.done && s.checkboxOn]}>{t.done && <Text style={s.check}>✓</Text>}</View>
        <Text style={[s.lineText, t.done && s.lineDone]}>{t.title}</Text>
        <Text style={[s.due, due.overdue && !t.done && s.overdue]}>{due.overdue ? due.text.replace(/^Overdue · /, '') : due.text}</Text>
        {due.overdue && !t.done && draftPrompt(t.title) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ask Dot to draft: ${t.title}`}
            hitSlop={8}
            onPress={() => router.push({ pathname: '/ask', params: { q: draftPrompt(t.title)! } })}
            style={({ pressed }) => [s.draftChip, pressed && s.pressed]}>
            <Text style={s.draftChipText}>Draft</Text>
          </Pressable>
        )}
      </Pressable>
    );
  };
  return (
    <Glass strong radius={24} style={s.card}>
      {overdue.length > 0 && (
        <>
          <View style={s.groupHead}>
            <Text style={[s.upcomingTitle, s.overdueTitle]}>OVERDUE · {overdue.length}</Text>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onMoveOverdue(overdue.map((t) => t.id))}>
              <Text style={s.groupAction}>Move to today</Text>
            </Pressable>
          </View>
          {visible.map(row)}
          {overdue.length > SHOWN && (
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => setShowAll((v) => !v)}>
              <Text style={s.more}>{showAll ? 'Show less' : `Show ${overdue.length - SHOWN} more`}</Text>
            </Pressable>
          )}
        </>
      )}
      {next.length > 0 && (
        <>
          <Text style={[s.upcomingTitle, overdue.length > 0 && s.groupGap]}>UPCOMING</Text>
          {next.map(row)}
        </>
      )}
    </Glass>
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
      <Glass strong style={s.summaryCard}>
        <FireGlow />
        <Text style={s.processing}>Writing your day…</Text>
      </Glass>
    );
  }

  if (!summary) {
    return (
      <View style={s.summaryAsk}>
        <Pressable onPress={write} disabled={writing} accessibilityLabel="Summarize my day" style={({ pressed }) => pressed && s.pressed}>
          <Glass radius={999} style={s.summaryPill}>
            <Text style={s.spark}>✦</Text>
            <Text style={s.summaryPillText}>Summarize my day</Text>
          </Glass>
        </Pressable>
        {failed && <Text style={s.error}>{failed}</Text>}
      </View>
    );
  }

  return (
    <Glass strong style={s.summaryCard}>
      <FireGlow />
      <Text style={s.summaryText}>{summary}</Text>
      {isToday && (
        <Pressable onPress={write} disabled={writing} hitSlop={8} accessibilityLabel="Update summary" style={s.summaryUpdate}>
          <Text style={s.summaryAction}>{writing ? 'Updating…' : '↻ Update'}</Text>
        </Pressable>
      )}
      {failed && <Text style={s.error}>{failed}</Text>}
    </Glass>
  );
}

/** "2:37 PM" — Android's default locale formatting gives a 24h "02:37" with no AM/PM. */
function clockTime(d: Date) {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** A count; tapping one with a question asks Dot it (like a suggested prompt). */
function Stat({ value, label, ask }: { value: number; label: string; ask?: string }) {
  const tile = (
    <Glass radius={999} style={s.stat}>
      <DotNumber value={value} dot={3.5} />
      <Text style={s.statLabel}>{label}</Text>
    </Glass>
  );
  if (!ask || !value) return <View style={s.statWrap}>{tile}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}. Ask Dot`}
      onPress={() => router.push({ pathname: '/ask', params: { q: ask } })}
      style={({ pressed }) => [s.statWrap, pressed && { opacity: 0.85 }]}>
      {tile}
    </Pressable>
  );
}

function Moment({
  seg,
  onRetry,
  onToggle,
  onDelete,
}: {
  seg: DaySegment;
  onRetry: () => void;
  onToggle: (memoryId: string, done: boolean) => void;
  onDelete: () => void;
}) {
  const time = clockTime(new Date(seg.started_at));
  const by = (k: Memory['kind']) => seg.memories.filter((m) => m.kind === k);
  const todos = [...by('task'), ...by('event')];
  const ideas = by('idea');
  const people = mergePeople(by('person'));
  const topic = by('topic')[0];
  const scene = sceneLabel(seg);

  return (
    <View style={s.moment}>
      <View style={s.metaRow}>
        <View style={[s.dot, seg.status === 'failed' && s.dotFailed]} />
        <Text style={s.time}>{time}</Text>
        {scene && <Text style={s.scene}>{scene}</Text>}
        {topic && <Text style={s.topic}>{topic.title.toUpperCase()}</Text>}
        {seg.status === 'extracted' && (
          <Pressable
            onPress={() => Share.share({ message: momentText(seg) }).catch(() => {})}
            hitSlop={10}
            accessibilityLabel={`Share moment at ${time}`}
            style={s.shareBtn}>
            <Text style={s.deleteText}>Share</Text>
          </Pressable>
        )}
        <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel={`Delete moment at ${time}`} style={seg.status === 'extracted' ? s.deleteNext : s.deleteBtn}>
          <Text style={s.deleteText}>Delete</Text>
        </Pressable>
      </View>

      <Glass strong radius={24} style={s.card}>
        {seg.status === 'extracted' ? (
          <>
            <Text style={s.summary}>{seg.summary || seg.transcript || 'Nothing worth remembering.'}</Text>
            <SideTalk seg={seg} />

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
                  <Pressable
                    onPress={() => addToCalendar(m.title, m.due_at!, m.details).catch(() => {})}
                    disabled={Platform.OS === 'web'}
                    hitSlop={8}
                    accessibilityLabel={`Add ${m.title} to calendar`}>
                    <Text style={[s.due, s.dueLink]}>
                      {new Date(m.due_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ＋
                    </Text>
                  </Pressable>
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

            <Conversation seg={seg} />
          </>
        ) : seg.status === 'failed' ? (
          <Pressable onPress={onRetry}>
            <Text style={s.error}>Couldn’t process · tap to retry</Text>
          </Pressable>
        ) : (
          <Text style={s.processing}>{seg.status === 'transcribed' ? 'Understanding…' : 'Listening back…'}</Text>
        )}
      </Glass>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: tabBarSpace + 24, alignItems: 'center' },
  column: { width: '100%', maxWidth: 620 },

  date: { color: W.accent, fontFamily: W.mono, fontSize: 11, letterSpacing: 2 },
  title: { color: W.text, fontSize: 36, fontWeight: '200', marginTop: 4, letterSpacing: -0.5 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 20, marginBottom: 28 },
  statWrap: { flex: 1 },
  draftChip: { marginLeft: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(242,106,27,0.12)' },
  draftChipText: { fontSize: 13, fontWeight: '600', color: W.accent },
  stat: { paddingVertical: 14, paddingHorizontal: 18, gap: 8 },
  statLabel: { color: W.muted, fontSize: 12 },
  empty: { color: W.muted, fontSize: 14, lineHeight: 21 },

  moment: { marginBottom: 28 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.accent, borderWidth: 2, borderColor: W.glow },
  dotFailed: { backgroundColor: W.danger },
  time: { color: W.muted, fontFamily: W.mono, fontSize: 11 },
  topic: {
    color: W.char, fontFamily: W.mono, fontSize: 9, letterSpacing: 1, backgroundColor: W.glow,
    borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden',
  },

  deleteBtn: { marginLeft: 'auto' },
  shareBtn: { marginLeft: 'auto' },
  deleteNext: { marginLeft: 14 },
  dueLink: { textDecorationLine: 'underline' },
  deleteText: { color: W.muted, fontSize: 12 },
  scene: { color: W.muted, fontFamily: W.mono, fontSize: 9, letterSpacing: 1 },
  card: { padding: 20, gap: 14 },
  summary: { color: W.text, fontSize: 17, lineHeight: 25, fontWeight: '300' },

  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineText: { color: W.text, fontSize: 14, flex: 1, lineHeight: 20 },
  checkbox: {
    width: 20, height: 20, borderRadius: 7, borderWidth: 1.5, borderColor: W.line,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: W.accent, borderColor: W.accent },
  nudge: { paddingVertical: 6 },
  nudgeText: { color: W.accent, fontSize: 14, fontWeight: '500' },
  looseHead: { color: W.text, fontSize: 13, fontWeight: '600', marginTop: 2 },
  upcomingTitle: { color: W.muted, fontFamily: W.mono, fontSize: 10, letterSpacing: 2 },
  overdue: { color: W.danger },
  overdueTitle: { color: W.danger },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupAction: { color: W.accent, fontSize: 13, fontWeight: '600' },
  groupGap: { marginTop: 8 },
  more: { color: W.muted, fontSize: 13, paddingLeft: 36 },
  check: { color: W.onAccent, fontSize: 12, fontWeight: '700', lineHeight: 14 },
  lineDone: { color: W.muted, textDecorationLine: 'line-through' },
  due: { color: W.accent, fontFamily: W.mono, fontSize: 11 },
  ideaMark: { color: W.accent, fontSize: 13, width: 16, textAlign: 'center' },

  people: { gap: 10, marginTop: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: W.line },
  person: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: W.glow,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: W.accent, fontSize: 12, fontWeight: '600' },
  said: { flex: 1, lineHeight: 22 },
  name: { color: W.text, fontSize: 14, fontWeight: '500' },
  saidText: { color: W.muted, fontSize: 14 },

  summaryCard: { padding: 22, gap: 12, marginBottom: 28 },
  summaryAction: { color: W.muted, fontSize: 13 },
  summaryUpdate: { alignSelf: 'flex-start' },
  summaryText: { color: W.text, fontSize: 18, lineHeight: 27, fontWeight: '300' },
  summaryAsk: { marginBottom: 28, gap: 8 },
  summaryPill: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 20 },
  spark: { color: W.accent, fontSize: 16 },
  summaryPillText: { color: W.text, fontSize: 15, fontWeight: '500' },
  pressed: { opacity: 0.6 },
  processing: { color: W.muted, fontSize: 14, fontStyle: 'italic' },
  error: { color: W.danger, fontSize: 14 },
});
