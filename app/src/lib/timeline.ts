import { dayKey } from '@/lib/dates';
import { forgetSince, planForget, type ForgettableSegment } from '@/lib/forget-plan';
import { supabase } from '@/lib/supabase';

export { dayKey };

export type MemoryKind = 'task' | 'idea' | 'person' | 'topic' | 'event' | 'decision';

export type Memory = {
  id: string;
  kind: MemoryKind;
  title: string;
  details: string | null;
  due_at: string | null;
  done: boolean;
  /** Tasks only: 'me' = the owner owes it, 'them' = someone owes the owner. */
  owed?: 'me' | 'them' | 'unknown' | null;
  who?: string | null;
};

export type DaySegment = {
  id: string;
  started_at: string;
  status: 'uploaded' | 'transcribing' | 'transcribed' | 'extracted' | 'failed';
  summary: string | null;
  transcript: string | null;
  /** Lines with speakers, when Gemini could tell voices apart. */
  speaker_labels: Line[] | null;
  scene: Scene | null;
  threads: Thread[] | null;
  memories: Memory[];
};

export type Line = { at: string; speaker: string; to: string; thread: number; text: string };
export type Scene = { kind: string; place: string; note: string };
export type Thread = { id: number; title: string; main: boolean; summary?: string };

/** All segments (with their memories) that started on the given local day, newest first. */
export async function loadDay(day: Date): Promise<DaySegment[]> {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const { data, error } = await supabase
    .from('segments')
    .select('id, started_at, status, summary, transcript, speaker_labels, scene, threads, memories(id, kind, title, details, due_at, done, owed, who)')
    .gte('started_at', start.toISOString())
    .lt('started_at', end.toISOString())
    .order('started_at', { ascending: false });

  if (error) throw error;
  // Hide recordings that turned out to be silence (processed, but nothing was said).
  return ((data ?? []) as DaySegment[]).filter(
    (s) => !(s.status === 'extracted' && !s.transcript?.trim() && !s.summary?.trim() && s.memories.length === 0),
  );
}

/** Tick or untick a task/event. RLS ensures users can only change their own memories. */
export async function setDone(memoryId: string, done: boolean) {
  const { error } = await supabase.from('memories').update({ done }).eq('id', memoryId);
  if (error) throw error;
}

/** Move tasks to a new due time (e.g. overdue ones to this evening). */
export async function moveTasks(ids: string[], dueAt: string) {
  if (!ids.length) return;
  const { error } = await supabase.from('memories').update({ due_at: dueAt }).in('id', ids);
  if (error) throw error;
}

export type DayEntry = { key: string; date: Date; moments: number };

/** Days that have moments, newest first, with how many moments each has (last 90 days). */
export async function listDays(): Promise<DayEntry[]> {
  const since = new Date();
  since.setDate(since.getDate() - 90);
  since.setHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from('segments')
    .select('started_at')
    .gte('started_at', since.toISOString())
    .order('started_at', { ascending: false })
    .limit(5000);
  if (error) throw error;

  const days = new Map<string, DayEntry>();
  for (const { started_at } of data ?? []) {
    const d = new Date(started_at);
    const key = dayKey(d);
    const entry = days.get(key);
    if (entry) entry.moments++;
    else days.set(key, { key, date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), moments: 1 });
  }
  return [...days.values()];
}

/**
 * Permanently remove moments: their extracted memories, any audio still in storage,
 * the segment rows, and the saved summaries of the days they were on (those would
 * otherwise keep mentioning what was forgotten). RLS limits all of it to the user's own rows.
 */
async function forgetSegments(segments: ForgettableSegment[]) {
  const plan = planForget(segments, dayKey);
  if (plan.segmentIds.length === 0) return 0;
  // memories.segment_id is "on delete set null", so delete them explicitly first.
  const mem = await supabase.from('memories').delete().in('segment_id', plan.segmentIds);
  if (mem.error) throw mem.error;
  // Facts learned from these moments are forgotten with them.
  const facts = await supabase.from('facts').delete().in('segment_id', plan.segmentIds);
  if (facts.error) throw facts.error;
  if (plan.audioPaths.length) {
    const st = await supabase.storage.from('audio').remove(plan.audioPaths);
    if (st.error) throw st.error;
  }
  const seg = await supabase.from('segments').delete().in('id', plan.segmentIds);
  if (seg.error) throw seg.error;
  const dig = await supabase.from('digests').delete().in('day', plan.days);
  if (dig.error) throw dig.error;
  return plan.segmentIds.length;
}

/** Delete one moment. */
export async function deleteMoment(id: string) {
  const { data, error } = await supabase.from('segments').select('id, started_at, audio_path').eq('id', id);
  if (error) throw error;
  return forgetSegments(data ?? []);
}

/** "Forget the last N minutes": delete every moment that started since then. Returns how many. */
export async function forgetRecent(minutes: number) {
  const { data, error } = await supabase
    .from('segments')
    .select('id, started_at, audio_path')
    .gte('started_at', forgetSince(minutes).toISOString());
  if (error) throw error;
  return forgetSegments(data ?? []);
}

export type UpcomingTask = { id: string; kind: string; title: string; due_at: string; done: boolean };

/**
 * Open tasks with a due date, whatever day they were said on: overdue ones from the last week first,
 * then the next 30 days. "By Friday" said on Tuesday shows here, not only under Tuesday's moment.
 */
export async function loadUpcoming(now = new Date()): Promise<UpcomingTask[]> {
  const from = new Date(now.getTime() - 7 * 86_400_000);
  const to = new Date(now.getTime() + 30 * 86_400_000);
  const { data, error } = await supabase
    .from('memories')
    .select('id, kind, title, due_at, done')
    .in('kind', ['task', 'event'])
    .eq('done', false)
    .gte('due_at', from.toISOString())
    .lte('due_at', to.toISOString())
    .order('due_at')
    .limit(20);
  if (error) throw error;
  return (data ?? []) as UpcomingTask[];
}
