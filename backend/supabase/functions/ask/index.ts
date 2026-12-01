// Supabase Edge Function: ask
// POST { question, history?: {role:'user'|'assistant', content}[], timezone?: string } with the user's auth header.
// Answers from the caller's own memories only, citing the moments it used.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, embed, generate, json } from '../_shared/ai.ts';

type Turn = { role: 'user' | 'assistant'; content: string };
type Moment = {
  id: string;
  started_at: string;
  summary: string | null;
  transcript: string | null;
  memories: { kind: string; title: string; details: string | null; due_at: string | null }[];
};

const RECENT = 12; // always include the latest moments ("what happened today?")
const MATCHES = 10; // semantic matches per source
const MAX_MOMENTS = 16;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    // A client acting AS the user: RLS + auth.uid() in search_memory keep results to their own rows.
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);

    const body = await req.json();
    const question = String(body.question ?? '').trim().slice(0, 1000);
    if (!question) return json({ error: 'Ask something' }, 400);
    const history: Turn[] = (Array.isArray(body.history) ? body.history : [])
      .filter((t: Turn) => (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string')
      .slice(-6);
    const timezone = typeof body.timezone === 'string' ? body.timezone : 'UTC';

    // 1. Find relevant moment ids: semantic matches (best effort) + most recent.
    const ids = new Set<string>();
    try {
      const [qv] = await embed([question]);
      const { data: hits } = await db.rpc('search_memory', { query_embedding: qv, match_count: MATCHES });
      for (const h of (hits ?? []) as { segment_id: string | null; similarity: number }[]) {
        if (h.segment_id && h.similarity > 0.35) ids.add(h.segment_id);
      }
    } catch (e) {
      console.warn('semantic search skipped:', e instanceof Error ? e.message : e);
    }
    const { data: recent } = await db
      .from('segments')
      .select('id')
      .eq('status', 'extracted')
      .order('started_at', { ascending: false })
      .limit(RECENT);
    for (const r of recent ?? []) ids.add(r.id);

    if (!ids.size) {
      return json({ answer: "I don't have any memories yet. Capture a moment first, then ask me about it.", sources: [] });
    }

    // 2. Load those moments with their extracted memories.
    const { data: rows, error: rowsErr } = await db
      .from('segments')
      .select('id, started_at, summary, transcript, memories(kind, title, details, due_at)')
      .in('id', [...ids].slice(0, MAX_MOMENTS))
      .order('started_at', { ascending: true });
    if (rowsErr) throw new Error(rowsErr.message);
    const moments = (rows ?? []) as Moment[];

    const fmt = (iso: string) =>
      new Date(iso).toLocaleString('en-GB', {
        timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
      });

    const context = moments
      .map((m, i) => {
        const items = m.memories
          .map((x) => `${x.kind}: ${x.title}${x.details ? ` (${x.details})` : ''}${x.due_at ? ` [due ${fmt(x.due_at)}]` : ''}`)
          .join('; ');
        const excerpt = (m.transcript ?? '').slice(0, 600);
        return `[M${i + 1}] ${fmt(m.started_at)}\nSummary: ${m.summary ?? '-'}\nItems: ${items || '-'}\nTranscript: ${excerpt || '-'}`;
      })
      .join('\n\n');

    const convo = history.map((t) => `${t.role === 'user' ? 'User' : 'Weare'}: ${t.content}`).join('\n');

    // 3. Answer strictly from the memories.
    const answer = await generate({
      temperature: 0.3,
      system: `You are Weare, the user's personal memory. You only know what is in their captured moments below.
Rules:
- Answer ONLY from the moments. If they don't contain the answer, say so briefly and suggest what to capture.
- Be short and warm, like a friend with a perfect memory: 1-4 sentences, or a few bullet points for lists.
- Name people and say who said what when the moments show it.
- Cite the moments you used inline as [M1], [M2].
- Times: the user's timezone is ${timezone}; "now" is ${fmt(new Date().toISOString())}.
- Reply in English. Only if the user wrote in Roman Urdu, reply in Roman Urdu. Never use Urdu (Arabic) script.
- Never invent people, promises, dates or facts.`,
      prompt: `${convo ? `Conversation so far:\n${convo}\n\n` : ''}Moments:\n${context}\n\nUser asks: ${question}`,
    });

    const cited = new Set([...answer.matchAll(/\[M(\d+)\]/g)].map((m) => Number(m[1]) - 1));
    const sources = moments
      .map((m, i) => ({ ref: `M${i + 1}`, segment_id: m.id, happened_at: m.started_at, summary: m.summary }))
      .filter((_, i) => cited.has(i));

    return json({ answer: answer.trim(), sources });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('ask', message);
    return json({ error: message }, 500);
  }
});
