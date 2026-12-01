import { supabase } from '@/lib/supabase';

export type MemoryKind = 'task' | 'idea' | 'person' | 'topic' | 'event';

export type Memory = {
  id: string;
  kind: MemoryKind;
  title: string;
  details: string | null;
  due_at: string | null;
  done: boolean;
};

export type DaySegment = {
  id: string;
  started_at: string;
  status: 'uploaded' | 'transcribing' | 'transcribed' | 'extracted' | 'failed';
  summary: string | null;
  transcript: string | null;
  memories: Memory[];
};

/** All segments (with their memories) that started on the given local day, newest first. */
export async function loadDay(day: Date): Promise<DaySegment[]> {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const { data, error } = await supabase
    .from('segments')
    .select('id, started_at, status, summary, transcript, memories(id, kind, title, details, due_at, done)')
    .gte('started_at', start.toISOString())
    .lt('started_at', end.toISOString())
    .order('started_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as DaySegment[];
}

/** Tick or untick a task/event. RLS ensures users can only change their own memories. */
export async function setDone(memoryId: string, done: boolean) {
  const { error } = await supabase.from('memories').update({ done }).eq('id', memoryId);
  if (error) throw error;
}

export type DayEntry = { key: string; date: Date; moments: number };

/** Local calendar-day key, e.g. "2026-12-01". Days follow the phone's timezone, not UTC. */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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
