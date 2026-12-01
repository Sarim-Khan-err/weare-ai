// Supabase Edge Function: digest
// POST { day: 'YYYY-MM-DD', from: ISO, to: ISO, timezone } with the user's auth header.
// `from`/`to` are the bounds of that day in the user's local time (the app computes them).
// Writes a short journal-style summary of the day to `digests` and returns { day, summary }.
// Returns { day, summary: null } when the day has nothing to summarise yet.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, generate, json } from '../_shared/ai.ts';

type Moment = {
  started_at: string;
  summary: string | null;
  memories: { kind: string; title: string; details: string | null; done: boolean }[];
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    // Acting as the user: RLS limits every read and write to their own rows.
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);

    const { day, from, to, timezone: tz } = await req.json();
    const timezone = typeof tz === 'string' && tz ? tz : 'UTC';
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(from)) || isNaN(Date.parse(to))) {
      return json({ error: 'Expected { day: YYYY-MM-DD, from, to }' }, 400);
    }

    const { data, error } = await db
      .from('segments')
      .select('started_at, summary, memories(kind, title, details, done)')
      .eq('status', 'extracted')
      .gte('started_at', from)
      .lt('started_at', to)
      .order('started_at', { ascending: true });
    if (error) throw new Error(error.message);

    const moments = ((data ?? []) as Moment[]).filter((m) => m.summary?.trim() || m.memories.length);
    if (!moments.length) return json({ day, summary: null });

    const localTime = (iso: string) => {
      try {
        return new Date(iso).toLocaleTimeString('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' });
      } catch {
        return '';
      }
    };
    const lines = moments
      .map((m) => {
        const items = m.memories
          .filter((x) => x.kind !== 'task' && x.kind !== 'event')
          .map((x) => `${x.kind}: ${x.title}${x.details ? ` (${x.details})` : ''}`)
          .join('; ');
        return `- ${localTime(m.started_at)}: ${m.summary ?? ''}${items ? ` | ${items}` : ''}`;
      })
      .join('\n');

    // Open items are listed explicitly so the model can't invent "things left to do".
    const open = moments
      .flatMap((m) => m.memories)
      .filter((x) => (x.kind === 'task' || x.kind === 'event') && !x.done)
      .map((x) => `- ${x.title}`);

    const summary = (
      await generate({
        temperature: 0.3,
        system: `You write the user's end-of-day journal entry from their captured moments.
- 2-4 short sentences, plain and factual, second person ("You talked with Shahzad about...").
- Report what happened and what people said. Never attribute feelings, opinions or reactions
  (liked, valued, felt, enjoyed) unless someone actually said them.
- Lead with what mattered most; mention people by name and what they said or wanted.
- Mention clock times only if they matter, and only as given (they are already the user's local time).
- If OPEN ITEMS lists anything, end with a short mention of it. If it says "none", do not mention
  anything left to do, pending or to decide.
- Ignore moments that carry no content (e.g. a recording that only says it ended).
- English only (Roman Urdu words are fine if they were used). Never use Urdu script.
- Use only what is given. Never invent anything. No headings, no bullet points.`,
        prompt: `MOMENTS:\n${lines}\n\nOPEN ITEMS:\n${open.length ? open.join('\n') : 'none'}`,
      })
    ).trim();
    if (!summary) throw new Error('No summary was generated');

    const { error: saveErr } = await db
      .from('digests')
      .upsert({ user_id: userData.user.id, day, summary, created_at: new Date().toISOString() }, { onConflict: 'user_id,day' });
    if (saveErr) throw new Error(`Could not save summary: ${saveErr.message}`);

    return json({ day, summary });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('digest', message);
    return json({ error: message }, 500);
  }
});
