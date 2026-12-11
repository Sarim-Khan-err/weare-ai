// Supabase Edge Function: ask
// POST { question, chat_id?: string, timezone?: string, save?: boolean } with the user's auth header.
// Answers from the caller's own memories only, citing the moments it used.
// Every exchange is saved to chats/chat_messages; omit chat_id to start a new chat.
// Replies with an NDJSON stream (see NDJSON_HEADERS below); errors before streaming are JSON { error }.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, embed, generateStream, json } from '../_shared/ai.ts';
import { isReminder, wantsAction } from '../_shared/commands.ts';
import { searchWords } from '../_shared/keywords.ts';
import { draftActions } from '../_shared/pipeline.ts';
import { timeRange, tzOffset, type Range } from '../_shared/timerange.ts';

// Streamed reply: one JSON object per line.
//   {type:'delta', text}                          as the answer is written
//   {type:'done', answer, sources, chat_id}       once saved
//   {type:'error', message}                       if generation fails mid-way
const NDJSON_HEADERS = { ...cors, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' };

/** Logs how long each step took, e.g. "ask timing context=420ms first_word=1300ms done=2100ms". */
function startTimer() {
  const t0 = Date.now();
  const marks: string[] = [];
  return {
    mark: (name: string) => marks.push(`${name}=${Date.now() - t0}ms`),
    log: () => console.log('ask timing', marks.join(' ')),
  };
}

function ndjsonOnce(events: unknown[]) {
  return new Response(events.map((e) => JSON.stringify(e)).join('\n') + '\n', { headers: NDJSON_HEADERS });
}

type Turn = { role: 'user' | 'assistant'; content: string };
type Moment = {
  id: string;
  started_at: string;
  summary: string | null;
  transcript: string | null;
  memories: { kind: string; title: string; details: string | null; due_at: string | null }[];
};

const RECENT = 12; // latest moments (in the asked-about time, if one was named)
const MATCHES = 15; // meaning-based matches per source
const WORD_MATCHES = 12; // keyword matches (names, exact words)
const MAX_MOMENTS = 30;
const MAX_DAYS = 45; // day summaries for broad questions ("what did I do last month?")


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
    const timezone = typeof body.timezone === 'string' ? body.timezone : 'UTC';
    const userId = userData.user.id;

    // Gather context in parallel: saved turns, meaning-based matches, latest moments.
    // RLS keeps every query to the caller's own rows.
    let chatId: string | null = typeof body.chat_id === 'string' ? body.chat_id : null;
    const timer = startTimer();

    const historyP = (async (): Promise<Turn[]> => {
      if (!chatId) return [];
      const { data, error } = await db
        .from('chat_messages')
        .select('role, content')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: false })
        .limit(6);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Turn[]).reverse();
    })();

    // Save the exchange to the chat (creating it on the first question) and reply.
    // Agents (MCP) pass save:false so their questions don't fill the user's chat history.
    const save = async (answer: string, sources: unknown[]): Promise<string | null> => {
      if (body.save === false) return null;
      if (!chatId) {
        const title = question.length > 60 ? `${question.slice(0, 57).trimEnd()}…` : question;
        const { data: chat, error: chatErr } = await db
          .from('chats')
          .insert({ user_id: userId, title })
          .select('id')
          .single();
        if (chatErr || !chat) throw new Error(`Could not save chat: ${chatErr?.message}`);
        chatId = chat.id;
      }
      const { error: msgErr } = await db.from('chat_messages').insert([
        { chat_id: chatId, user_id: userId, role: 'user', content: question },
        { chat_id: chatId, user_id: userId, role: 'assistant', content: answer, sources },
      ]);
      if (msgErr) throw new Error(`Could not save messages: ${msgErr.message}`);
      await db.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
      return chatId!;
    };

    // Typed requests ("email Sara the deck", "remind me to call mum at 6") become the same approve
    // cards as spoken "Hey Dot" ones. Nothing is sent from here.
    if (wantsAction(question)) {
      const { data: people } = await db.from('memories').select('title, details').eq('kind', 'person')
        .gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).limit(40);
      const offset = tzOffset(timezone);
      const history = await historyP;
      const convo = history.map((t) => `${t.role === 'user' ? 'User' : 'Dot'}: ${t.content}`).join('\n');
      const drafts = await draftActions(people ?? [], [question], `${convo}\nUser: ${question}`, new Date().toISOString(), offset);
      const made: { id: string; kind: string; title: string }[] = [];
      const lines: string[] = [];
      for (const d of drafts) {
        const when = typeof d.draft.when === 'string' ? d.draft.when : null;
        if (d.kind === 'task' || isReminder(question)) {
          const { error } = await db.from('memories').insert({
            user_id: userId, kind: 'task', title: d.title.replace(/^remind (me )?to /i, ''), due_at: when, owed: 'me',
            details: `You typed: “${question}”`,
          });
          if (error) throw new Error(error.message);
          lines.push(when ? `Added “${d.title}” for ${new Date(when).toLocaleString('en-GB', { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}. I'll remind you then.` : `Added “${d.title}” to your tasks.`);
          continue;
        }
        const { data: row, error } = await db.from('actions')
          .insert({ user_id: userId, kind: d.kind, title: d.title, said: question, draft: d.draft }).select('id').single();
        if (error) throw new Error(error.message);
        made.push({ id: row.id, kind: d.kind, title: d.title });
        lines.push(`Drafted: **${d.title}**. Check it and tap ${d.kind === 'email' ? 'Send' : d.kind === 'calendar' ? 'Add' : 'Approve'} below.`);
      }
      const answer = lines.join('\n') || "I couldn't tell what to do there. Try “email Sara the deck” or “set a meeting with Ali Friday 3pm”.";
      return ndjsonOnce([
        { type: 'delta', text: answer },
        { type: 'done', answer, sources: [], actions: made, tasks_added: drafts.length - made.length, chat_id: await save(answer, []) },
      ]);
    }

    // Which stretch of time is the question about? ("last month", "pichle hafte"), or null for all.
    const range: Range | null = timeRange(question, new Date(), tzOffset(timezone));
    const between = range ? { from_at: range.from.toISOString(), to_at: range.to.toISOString() } : null;

    // Best effort: if embeddings are slow or busy we still answer from keywords and recent moments.
    const semanticP = (async (): Promise<string[]> => {
      try {
        const [qv] = await embed([question], { fast: true });
        const { data: hits } = between
          ? await db.rpc('search_memory_between', { query_embedding: qv, match_count: MATCHES, ...between })
          : await db.rpc('search_memory', { query_embedding: qv, match_count: MATCHES });
        return ((hits ?? []) as { segment_id: string | null; similarity: number }[])
          .filter((h) => h.segment_id && h.similarity > 0.35)
          .sort((a, b) => b.similarity - a.similarity)
          .map((h) => h.segment_id!);
      } catch (e) {
        console.warn('semantic search skipped:', e instanceof Error ? e.message : e);
        return [];
      }
    })();

    // Names and exact words ("NUST", "Bilal", "XIAO") that meaning-based search can miss.
    const wordsP = (async (): Promise<string[]> => {
      const words = searchWords(question);
      if (!words) return [];
      const { data, error } = await db.rpc('search_words', { words, match_count: WORD_MATCHES, ...(between ?? {}) });
      if (error) {
        console.warn('word search skipped:', error.message);
        return [];
      }
      return ((data ?? []) as { segment_id: string | null; rank: number }[])
        .sort((a, b) => b.rank - a.rank)
        .map((h) => h.segment_id!)
        .filter(Boolean);
    })();

    let recentQ = db.from('segments').select('id').eq('status', 'extracted');
    if (between) recentQ = recentQ.gte('started_at', between.from_at).lt('started_at', between.to_at);
    const recentP = recentQ.order('started_at', { ascending: false }).limit(RECENT);

    // For a time range, the saved day summaries cover days that individual moments can't.
    const daysP = range
      ? db.from('digests').select('day, summary')
        .gte('day', range.from.toISOString().slice(0, 10)).lte('day', range.to.toISOString().slice(0, 10))
        .order('day', { ascending: true }).limit(MAX_DAYS)
      : Promise.resolve({ data: [] as { day: string; summary: string }[] });

    const [history, semanticIds, wordIds, { data: recent }, { data: dayRows }] = await Promise.all([
      historyP, semanticP, wordsP, recentP, daysP,
    ]);
    timer.mark('context');
    // Best matches first, so the cap keeps the most relevant moments.
    const ids = new Set<string>();
    const lists = [semanticIds, wordIds, (recent ?? []).map((r) => r.id)];
    for (let i = 0; ids.size < MAX_MOMENTS && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && ids.size < MAX_MOMENTS) ids.add(l[i]);
    }
    const days = (dayRows ?? []) as { day: string; summary: string }[];


    if (!ids.size && !days.length) {
      const answer = "I don't have any memories yet. Capture a moment first, then ask me about it.";
      return ndjsonOnce([
        { type: 'delta', text: answer },
        { type: 'done', answer, sources: [], chat_id: await save(answer, []) },
      ]);
    }

    // 2. Load those moments with their extracted memories.
    const { data: rows, error: rowsErr } = ids.size
      ? await db
        .from('segments')
        .select('id, started_at, summary, transcript, memories(kind, title, details, due_at)')
        .in('id', [...ids])
        .order('started_at', { ascending: true })
      : { data: [], error: null };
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
        const excerpt = (m.transcript ?? '').slice(0, 500);
        return `[M${i + 1}] ${fmt(m.started_at)}\nSummary: ${m.summary ?? '-'}\nItems: ${items || '-'}\nTranscript: ${excerpt || '-'}`;
      })
      .join('\n\n');

    const dayContext = days.length
      ? `Day summaries${range ? ` (${range.label})` : ''}:\n${days.map((d) => `${d.day}: ${d.summary}`).join('\n')}\n\n`
      : '';
    const timeNote = range
      ? `The question is about ${range.label} (${fmt(range.from.toISOString())} to ${fmt(range.to.toISOString())}). Only use moments from then.\n`
      : '';

    const convo = history.map((t) => `${t.role === 'user' ? 'User' : 'Dot'}: ${t.content}`).join('\n');

    // What Dot knows about the owner (kept or not yet reviewed), so answers fit them.
    const { data: factRows } = await db.from('facts').select('text').order('created_at', { ascending: false }).limit(60);
    const about = (factRows ?? []).map((f: { text: string }) => `- ${f.text}`).join('\n');

    // 3. Answer strictly from the memories, streamed to the client as it is written.
    const chunks = generateStream({
      temperature: 0.3,
      system: `You are Dot, the user's personal memory. You only know what is in their captured moments below.
Rules:
- Answer ONLY from the moments. If they don't contain the answer, say so briefly and suggest what to capture.
- Be short and warm, like a friend with a perfect memory: 1-4 sentences, or a few bullet points for lists.
- Name people and say who said what when the moments show it.
- Cite the moments you used inline as [M1], [M2]. Day summaries are background: don't cite them as [M].
- Times: the user's timezone is ${timezone}; "now" is ${fmt(new Date().toISOString())}.
- Reply in English. Only if the user wrote in Roman Urdu, reply in Roman Urdu. Never use Urdu (Arabic) script.
- Never invent people, promises, dates or facts.`,
      prompt: `${about ? `About the user (from their own words):\n${about}\n\n` : ''}${convo ? `Conversation so far:\n${convo}\n\n` : ''}${timeNote}${dayContext}Moments:\n${context || '-'}\n\nUser asks: ${question}`,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: unknown) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        try {
          let answer = '';
          for await (const text of chunks) {
            if (!answer) timer.mark('first_word');
            answer += text;
            send({ type: 'delta', text });
          }
          // Some models cite as 【M2】; store the canonical [M2] form.
          answer = answer.replace(/【\s*(M\d+)\s*】/g, '[$1]').trim();
          if (!answer) throw new Error('No answer was generated');

          const cited = new Set([...answer.matchAll(/\[M(\d+)\]/g)].map((m) => Number(m[1]) - 1));
          const sources = moments
            .map((m, i) => ({ ref: `M${i + 1}`, segment_id: m.id, happened_at: m.started_at, summary: m.summary }))
            .filter((_, i) => cited.has(i));
          send({ type: 'done', answer, sources, chat_id: await save(answer, sources) });
          timer.mark('done');
          timer.log();
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          console.error('ask stream', message);
          send({ type: 'error', message });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: NDJSON_HEADERS });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('ask', message);
    return json({ error: message }, 500);
  }
});
