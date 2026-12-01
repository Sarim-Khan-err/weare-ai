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
