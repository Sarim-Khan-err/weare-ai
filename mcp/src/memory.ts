// Read-only access to the signed-in user's memories, formatted as plain text for agents.

import { mergePeople } from '../../app/src/lib/names.ts';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config.ts';
import { accessToken, supabase } from './supabase.ts';

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

const onlyDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

type Memory = { kind: string; title: string; details: string | null; due_at: string | null; done: boolean };
type Moment = { id: string; started_at: string; summary: string | null; transcript: string | null; memories: Memory[] };

function formatMoment(m: Moment, withTranscript = false) {
  const lines = [`### ${when(m.started_at)}`, m.summary || '(no summary)'];
  for (const x of m.memories) {
    const tick = x.kind === 'task' || x.kind === 'event' ? (x.done ? ' [done]' : ' [open]') : '';
    const due = x.due_at ? ` (due ${when(x.due_at)})` : '';
    lines.push(`- ${x.kind}${tick}: ${x.title}${x.details ? ` — ${x.details}` : ''}${due}`);
  }
  if (withTranscript && m.transcript) lines.push(`Transcript: ${m.transcript}`);
  return lines.join('\n');
}

/** Ask Weare a question; answered from the user's memories with citations. Not saved to chat history. */
export async function askMemory(question: string): Promise<string> {
  const token = await accessToken();
  if (!token) throw new Error('Not signed in');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ question, chat_id: null, timezone: TZ, save: false }),
  });
  const text = await res.text();
  if (!res.ok) {
    let message = `Weare returned ${res.status}`;
    try {
      message = JSON.parse(text).error ?? message;
    } catch {}
    throw new Error(message);
  }
  for (const line of text.split('\n').filter(Boolean)) {
    const event = JSON.parse(line);
    if (event.type === 'error') throw new Error(event.message);
    if (event.type === 'done') {
      const sources = (event.sources as { ref: string; happened_at: string; summary: string | null }[])
        .map((s) => `[${s.ref}] ${when(s.happened_at)} — ${s.summary ?? ''}`)
        .join('\n');
      return sources ? `${event.answer}\n\nSources:\n${sources}` : event.answer;
    }
  }
  throw new Error('Weare did not finish the answer');
}

/** Unfinished tasks and upcoming events, soonest due first. */
export async function openTasks(): Promise<string> {
  const { data, error } = await supabase
    .from('memories')
    .select('kind, title, details, due_at, created_at')
    .in('kind', ['task', 'event'])
    .eq('done', false)
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  if (!data?.length) return 'No open tasks.';
  return data
    .map((t) => `- ${t.title}${t.details ? ` — ${t.details}` : ''}${t.due_at ? ` (due ${when(t.due_at)})` : ''} [${t.kind}, noted ${onlyDate(t.created_at)}]`)
    .join('\n');
}

/** Everything captured on one local day ('YYYY-MM-DD'; defaults to today). */
export async function getDay(date?: string): Promise<string> {
  const start = date ? new Date(`${date}T00:00:00`) : new Date();
  if (isNaN(start.getTime())) throw new Error('Use a date like 2026-12-01');
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [{ data, error }, { data: digest }] = await Promise.all([
    supabase
      .from('segments')
      .select('id, started_at, summary, transcript, memories(kind, title, details, due_at, done)')
      .eq('status', 'extracted')
      .gte('started_at', start.toISOString())
      .lt('started_at', end.toISOString())
      .order('started_at', { ascending: true }),
    supabase.from('digests').select('summary').eq('day', localDay(start)).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const moments = ((data ?? []) as Moment[]).filter((m) => m.summary?.trim() || m.memories.length);
  const head = `# ${onlyDate(start.toISOString())}`;
  if (!moments.length) return `${head}\nNothing was captured on this day.`;
  return [head, digest?.summary ? `Summary of the day: ${digest.summary}` : '', ...moments.map((m) => formatMoment(m))]
    .filter(Boolean)
    .join('\n\n');
}

/** Moments whose words match `query` (summary, transcript or extracted items), newest first. */
export async function searchMoments(query: string, limit = 10): Promise<string> {
  // Keep only characters that are safe inside a PostgREST filter value.
  const q = query.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim();
  if (!q) throw new Error('Search for at least one word');
  const like = `%${q}%`;

  const [bySegment, byMemory] = await Promise.all([
    supabase.from('segments').select('id').eq('status', 'extracted').or(`summary.ilike.${like},transcript.ilike.${like}`).limit(limit),
    supabase.from('memories').select('segment_id').or(`title.ilike.${like},details.ilike.${like}`).limit(limit),
  ]);
  if (bySegment.error) throw new Error(bySegment.error.message);
  if (byMemory.error) throw new Error(byMemory.error.message);

  const ids = [...new Set([...(bySegment.data ?? []).map((r) => r.id), ...(byMemory.data ?? []).map((r) => r.segment_id)])]
    .filter(Boolean)
    .slice(0, limit);
  if (!ids.length) return `No moments mention "${q}".`;

  const { data, error } = await supabase
    .from('segments')
    .select('id, started_at, summary, transcript, memories(kind, title, details, due_at, done)')
    .in('id', ids)
    .order('started_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Moment[]).map((m) => formatMoment(m, true)).join('\n\n');
}

/** People the user has talked to or about, with what each said and when they were last mentioned. */
export async function people(): Promise<string> {
  const { data, error } = await supabase
    .from('memories')
    .select('title, details, created_at')
    .eq('kind', 'person')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  if (!data?.length) return 'No people yet.';
  // Newest first, so each merged person keeps their latest spelling and date.
  return mergePeople(data)
    .map((p) => `- ${p.title}${p.details ? ` — ${p.details}` : ''} (last mentioned ${onlyDate(p.created_at)})`)
    .join('\n');
}

function localDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
