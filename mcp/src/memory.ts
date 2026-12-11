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

/** Ask Dot a question; answered from the user's memories with citations. Not saved to chat history. */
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
    let message = `Dot returned ${res.status}`;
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
  throw new Error('Dot did not finish the answer');
}

/** Unfinished tasks and upcoming events, soonest due first. */
export async function openTasks(): Promise<string> {
  const { data, error } = await supabase
    .from('memories')
    .select('id, kind, title, details, due_at, created_at')
    .in('kind', ['task', 'event'])
    .eq('done', false)
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  if (!data?.length) return 'No open tasks.';
  return data
    .map((t) => `- ${t.title}${t.details ? ` — ${t.details}` : ''}${t.due_at ? ` (due ${when(t.due_at)})` : ''} [${t.kind}, noted ${onlyDate(t.created_at)}, id ${t.id}]`)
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

/** One open task by id, or a readable error. Row-level security keeps it to the signed-in user's own. */
async function findTask(id: string) {
  const { data, error } = await supabase.from('memories').select('id, kind, title, due_at, done').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || !['task', 'event'].includes(data.kind)) throw new Error('No task with that id. Use open_tasks to get ids.');
  return data;
}

/** Mark a task done. The phone's Today screen shows it ticked, and its reminder is dropped. */
export async function completeTask(id: string): Promise<string> {
  const t = await findTask(id);
  if (t.done) return `"${t.title}" was already done.`;
  const { error } = await supabase.from('memories').update({ done: true }).eq('id', id);
  if (error) throw new Error(error.message);
  return `Marked done: "${t.title}".`;
}

/** Move a task's due date and time (ISO 8601 with offset, e.g. 2026-12-11T17:00:00+05:00). */
export async function rescheduleTask(id: string, dueAt: string): Promise<string> {
  const ms = Date.parse(dueAt);
  if (isNaN(ms)) throw new Error('Use a date and time like 2026-12-11T17:00:00+05:00');
  const t = await findTask(id);
  const { error } = await supabase.from('memories').update({ due_at: new Date(ms).toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
  return `"${t.title}" is now due ${when(new Date(ms).toISOString())}.`;
}

/**
 * Add a task for the user. It is saved inside a small "moment" so the phone's Today screen shows it
 * like any other (the app lists tasks under the moment they came from), and its reminder is scheduled.
 */
export async function addTask(title: string, details?: string, dueAt?: string): Promise<string> {
  let due: string | null = null;
  if (dueAt) {
    const ms = Date.parse(dueAt);
    if (isNaN(ms)) throw new Error('Use a date and time like 2026-12-11T17:00:00+05:00');
    due = new Date(ms).toISOString();
  }
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('Not signed in');
  const now = new Date().toISOString();
  const { data: seg, error: segErr } = await supabase
    .from('segments')
    .insert({ user_id: u.user.id, started_at: now, ended_at: now, capture_mode: 'agent', status: 'extracted', summary: `Your agent added a task: ${title}` })
    .select('id')
    .single();
  if (segErr) throw new Error(segErr.message);
  const { error } = await supabase
    .from('memories')
    .insert({ user_id: u.user.id, segment_id: seg.id, kind: 'task', title, details: details || null, due_at: due });
  if (error) {
    await supabase.from('segments').delete().eq('id', seg.id);
    throw new Error(error.message);
  }
  return `Added "${title}"${due ? `, due ${when(due)}` : ''}. It shows on the user's Today screen.`;
}

type ActionRow = { id: string; kind: string; title: string; said: string; draft: Record<string, unknown>; created_at: string };

/**
 * Requests the user spoke to their band ("Hey Dot, update the pricing on my website") and then
 * approved on their phone. These are the agent's to do; nothing here is unapproved.
 */
export async function approvedActions(): Promise<string> {
  const { data, error } = await supabase
    .from('actions')
    .select('id, kind, title, said, draft, created_at')
    .eq('status', 'approved')
    .order('created_at')
    .limit(20);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ActionRow[];
  if (!rows.length) return 'Nothing approved is waiting. The user approves requests on their phone first.';
  return rows
    .map((a) => {
      const d = a.draft ?? {};
      const steps = Array.isArray(d.steps) && d.steps.length ? `\n  steps: ${(d.steps as string[]).join(' → ')}` : '';
      const body = typeof d.body === 'string' && d.body ? `\n  draft: ${d.body}` : '';
      return `- [${a.id}] ${a.title} (${a.kind}, ${when(a.created_at)})\n  they said: "${a.said}"${steps}${body}`;
    })
    .join('\n');
}

/** Report back on an approved request: it shows as done (or failed, with why) on the phone. */
export async function finishAction(id: string, result: string, ok = true): Promise<string> {
  const { data, error } = await supabase.from('actions').select('id, title, status').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('No request with that id. Get ids from approved_actions.');
  if (data.status !== 'approved') throw new Error(`"${data.title}" is ${data.status}, not approved; only approved requests can be finished.`);
  const { error: upErr } = await supabase
    .from('actions')
    .update({ status: ok ? 'done' : 'dismissed', result: result.slice(0, 2000), decided_at: new Date().toISOString() })
    .eq('id', id);
  if (upErr) throw new Error(upErr.message);
  return ok ? `Done: "${data.title}".` : `Marked "${data.title}" as not done: ${result}`;
}

/** What Dot knows about the user, learned from their own words (preferences, people, routines). */
export async function aboutMe(): Promise<string> {
  const { data, error } = await supabase.from('facts').select('text, status').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  if (!data?.length) return 'Dot has not learned anything about the user yet.';
  return data.map((f) => `- ${f.text}${f.status === 'new' ? ' (not yet confirmed by the user)' : ''}`).join('\n');
}
