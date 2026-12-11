// Supabase Edge Function: process-segment
// POST { segment_id } with the user's auth header.
// audio -> Gemini listens (speakers, who to, setting, separate conversations); Whisper if Gemini fails
// -> extraction + embeddings -> rows -> delete audio.
//
// Secrets and model overrides: see ../_shared/ai.ts.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { calendarContext, fixWeekday } from '../_shared/calendar.ts';
import { findAsks, findForgetCommand } from '../_shared/commands.ts';
import { focusHeard } from '../_shared/focus.ts';
import { keepGrounded } from '../_shared/grounding.ts';
import { topPeople } from '../_shared/vocab.ts';
import { cors, embed, generate, json, listen, scriptOf, transcribe, voiceSample, type Heard, type VoiceSample } from '../_shared/ai.ts';

type Extracted = {
  summary: string;
  side: { id: number; summary: string }[];
  items: { kind: 'task' | 'idea' | 'person' | 'topic' | 'event' | 'decision'; title: string; details?: string; due_at?: string | null; said?: string; owed?: 'me' | 'them' | null; who?: string | null }[];
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let segmentId: string | undefined;
  let tzOffsetMin = 300; // phone's minutes east of UTC; older apps don't send it (most users are in Pakistan)

  try {
    // 1. Who is calling? Only the owner may process their segment.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);
    const userId = userData.user.id;

    const body = await req.json();
    segmentId = body.segment_id;
    if (Number.isInteger(body.tz_offset_min) && Math.abs(body.tz_offset_min) <= 14 * 60) tzOffsetMin = body.tz_offset_min;
    const { data: seg, error: segErr } = await admin
      .from('segments')
      .select('id, user_id, audio_path, started_at, ended_at, status, transcript, speaker_labels, scene, threads')
      .eq('id', segmentId)
      .single();
    if (segErr || !seg || seg.user_id !== userId) return json({ error: 'Segment not found' }, 404);
    // Need audio to transcribe, or a saved transcript to re-understand (audio is deleted after success).
    if (!seg.audio_path && !seg.transcript) return json({ error: 'Nothing to process' }, 409);

    // Atomic claim: only one run may process a segment. A parallel retry (auto + manual tap)
    // finds the status already changed and backs off instead of inserting duplicates.
    const { data: claimed } = await admin
      .from('segments')
      .update({ status: 'transcribing' })
      .eq('id', seg.id)
      .in('status', ['uploaded', 'failed'])
      .select('id');
    if (!claimed?.length) {
      segmentId = undefined; // not ours: don't mark it failed in the catch below
      return json({ error: 'Already processing' }, 409);
    }

    // 2. Listen (reuse earlier results when retrying a failed run).
    let transcript: string = seg.transcript ?? '';
    let heard: Heard | null = seg.speaker_labels
      ? { utterances: seg.speaker_labels, scene: seg.scene ?? { kind: 'other', place: '', note: '' }, threads: seg.threads ?? [] }
      : null;
    if (!transcript) {
      const { data: audio, error: dlErr } = await admin.storage.from('audio').download(seg.audio_path!);
      if (dlErr || !audio) throw new Error(`Download failed: ${dlErr?.message}`);
      const name = seg.audio_path!.split('/').pop()!;
      const vocab = await loadVocab(admin, seg.user_id);
      try {
        const voice = await loadVoice(admin, seg.user_id);
        heard = await listen(audio, name, vocab, voice);
        // Keep only the owner's own conversations: no TV, no strangers at the next table.
        const focus = focusHeard(heard, voice !== null);
        if (focus.droppedMedia || focus.droppedStrangers) {
          console.log('focus', seg.id, { media: focus.droppedMedia, strangers: focus.droppedStrangers });
        }
        const used = new Set(focus.utterances.map((u) => u.thread));
        let threads = heard.threads.filter((t) => used.has(t.id));
        // If the main conversation was strangers, the owner's own side conversation becomes the main one.
        if (threads.length && !threads.some((t) => t.main)) threads = threads.map((t, i) => ({ ...t, main: i === 0 }));
        heard = { ...heard, utterances: focus.utterances, threads };
        transcript = scriptOf(heard.utterances);
      } catch (e) {
        // Gemini busy or over its free limit: plain text without speakers is better than nothing.
        console.warn('listen failed, using whisper', seg.id, e instanceof Error ? e.message : e);
        heard = null;
        transcript = await transcribe(audio, name, vocab);
      }
    }

    // Silence or noise: Whisper often returns a stray word or two ("Okay.", "Thank you.")
    // for near-silent audio. Under 3 words there is nothing worth remembering.
    if (transcript.trim().split(/\s+/).filter(Boolean).length < 3) {
      if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
      await admin.from('segments').update({ status: 'extracted', transcript: '', audio_path: null }).eq('id', seg.id);
      return json({ ok: true, empty: true });
    }

    // Spoken privacy command ("Dot, forget that" / "forget the last 10 minutes"): delete instead
    // of remembering. Nothing from this recording is kept, including the command itself.
    const command = findForgetCommand(transcript);
    if (command) {
      const forgot = await forgetFor(admin, userId, seg, command);
      return json({ ok: true, forgot });
    }

    await admin
      .from('segments')
      .update({
        status: 'transcribed', transcript,
        speaker_labels: heard?.utterances ?? null, scene: heard?.scene ?? null, threads: heard?.threads ?? null,
      })
      .eq('id', seg.id);

    // 3. Understand.
    const extracted = await extract(transcript, seg.started_at, heard, tzOffsetMin);
    for (const item of extracted.items) {
      item.due_at = fixWeekday(item.title, item.details ?? '', item.due_at ?? null, seg.started_at, tzOffsetMin);
    }
    // TV, videos or music playing in the background: remember that it happened, but its words aren't
    // the owner's tasks or people (unless the owner is talking with someone during it).
    const ownerTalking = heard?.utterances.some((u) => /^me$/i.test(u.speaker) || /^me$/i.test(u.to)) ?? false;
    if (heard?.scene.kind === 'media' && !ownerTalking) extracted.items = extracted.items.filter((i) => i.kind === 'topic');
    // Dot is the assistant, not a person, and requests to it become actions, not tasks.
    extracted.items = extracted.items.filter((i) => !(i.kind === 'person' && /^dot$/i.test(i.title.trim())) && !/^dot$/i.test((i.who ?? '').trim()));
    // Drop anything the transcript doesn't back up (made-up tasks, people never named, past due dates).
    const before = extracted.items.length;
    extracted.items = keepGrounded(extracted.items, transcript, seg.started_at);
    if (extracted.items.length < before) console.log('dropped ungrounded items', seg.id, before - extracted.items.length);

    // Embeddings power search (week 3). If the provider is busy, save the memory anyway
    // with null vectors; they can be backfilled later.
    let segEmbedding: number[] | null = null;
    let itemEmbeddings: (number[] | null)[] = [];
    try {
      [segEmbedding, ...itemEmbeddings] = await embed([
        transcript,
        ...extracted.items.map((i) => `${i.title}. ${i.details ?? ''}`),
      ]);
    } catch (e) {
      console.warn('embeddings skipped', seg.id, e instanceof Error ? e.message : e);
    }

    // Replace, never append: a retried segment must not keep items from an earlier partial run.
    await admin.from('memories').delete().eq('segment_id', seg.id);
    if (extracted.items.length) {
      const { error: memErr } = await admin.from('memories').insert(
        extracted.items.map((item, idx) => ({
          user_id: userId,
          segment_id: seg.id,
          kind: item.kind,
          title: item.title,
          details: item.details ?? null,
          due_at: item.due_at ?? null,
          owed: item.kind === 'task' ? ownerOf(item.owed, heard) : null,
          who: item.kind === 'task' && item.who?.trim() ? item.who.trim() : null,
          embedding: itemEmbeddings[idx] ?? null,
        })),
      );
      if (memErr) throw new Error(`Saving memories failed: ${memErr.message}`);
    }

    // Requests to Dot ("Hey Dot, email the founders I met today") become proposed actions,
    // approved on the phone. Only the owner's own words count; TV and other people can't trigger one.
    // With a voice sample the owner's lines are "Me", and only those count. Without one we can't tell
    // voices apart, so the whole (already TV-free) transcript is used.
    const meLines = heard?.utterances.filter((u) => /^me$/i.test(u.speaker)) ?? [];
    const ownerWords = meLines.length ? meLines.map((u) => u.text).join('. ') : heard ? heard.utterances.map((u) => u.text).join('. ') : transcript;
    let proposed: string[] = [];
    const asks = heard?.scene.kind === 'media' && !ownerTalking ? [] : findAsks(ownerWords);
    await admin.from('actions').delete().eq('segment_id', seg.id).eq('status', 'proposed');
    if (asks.length) {
      try {
        const drafts = await draftActions(admin, userId, asks, transcript, seg.started_at);
        if (drafts.length) {
          const { error: actErr } = await admin.from('actions').insert(
            drafts.map((d) => ({ user_id: userId, segment_id: seg.id, kind: d.kind, title: d.title, said: d.said, draft: d.draft })),
          );
          if (actErr) console.warn('saving actions failed', seg.id, actErr.message);
          else proposed = drafts.map((d) => d.title);
        }
      } catch (e) {
        console.warn('drafting actions failed', seg.id, e instanceof Error ? e.message : e);
      }
    }

    // 4. Keep text, delete audio.
    if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
    await admin
      .from('segments')
      .update({
        status: 'extracted', embedding: segEmbedding, audio_path: null, summary: extracted.summary,
        threads: heard?.threads.length
          ? heard.threads.map((t) => ({ ...t, summary: t.main ? extracted.summary : extracted.side.find((x) => x.id === t.id)?.summary ?? '' }))
          : null,
      })
      .eq('id', seg.id);

    return json({ ok: true, items: extracted.items.length, actions: proposed });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('process-segment', segmentId, message);
    if (segmentId) await admin.from('segments').update({ status: 'failed' }).eq('id', segmentId);
    return json({ error: message }, 500);
  }
});

async function extract(transcript: string, startedAt: string, heard: Heard | null, tzOffsetMin: number): Promise<Extracted> {
  const side = heard?.threads.filter((t) => !t.main) ?? [];
  const main = heard?.threads.find((t) => t.main);
  const context = heard
    ? `Setting: ${heard.scene.kind}${heard.scene.place ? ` in a ${heard.scene.place}` : ''}${heard.scene.note ? ` (${heard.scene.note})` : ''}.
Each line is "Speaker → who it was said to: words". Lines are grouped into conversations:
- main (thread ${main?.id ?? 0}): ${main?.title ?? 'Main'}
${side.map((t) => `- side (thread ${t.id}): ${t.title}`).join('\n')}
The transcript below lists lines in order with [thread N] tags.`
    : 'Speakers were not separated in this transcript. Do not guess who said what.';
  const tagged = heard
    ? heard.utterances.map((u) => `[thread ${u.thread}] ${u.speaker}${u.to !== 'unknown' ? ` → ${u.to}` : ''}: ${u.text}`).join('\n')
    : transcript;

  const prompt = `You are the memory of the phone's owner. The recording started at ${startedAt}.
${calendarContext(startedAt, tzOffsetMin)}
${context}
Speech may mix Urdu and English. Write everything in clear English.
"Dot" is the owner's AI assistant, not a person: never list Dot as a person, and requests said to Dot
("Hey Dot, email Sara") are handled elsewhere, so never turn them into tasks or ideas.
Lines labelled "Me" were spoken by the owner. Write their own promises as their tasks ("Call Bilal"), what others
asked of them as tasks too, and never list "Me" as a person.
Return:
- summary: the MAIN conversation only, 1-2 short sentences (max 35 words), as the owner would journal it. Plain,
  specific, no filler. Name who said what when known ("The teacher explained recursion; the quiz is on Friday.").
  Never mix side talk into this summary.
- side: for each side conversation, {id, summary} with one sentence (max 20 words) of what was said and by whom.
- items: only what is worth remembering later, from any conversation. Usually 2-6, never more than 8.
  task: something someone promised or needs to do. Title starts with a verb ("Send Ali the deck").
        owed: "me" if the owner promised it or was asked to do it; "them" if someone else promised it to the
        owner ("Sara will send the contract" → title "Send the contract", owed "them", who "Sara").
        who: the other person involved, by name or role, or null.
  decision: something the people talking agreed or settled ("Launch moves to March"). Only clear decisions,
            not opinions. Title is the decision, under 10 words.
  event: a meeting, deadline, exam or plan with a time.
  idea: a new idea or suggestion. Title is the idea itself, under 8 words.
  person: each NAMED person ONCE (Shahzad/Shehzad = one). title = their name or role ("Teacher"); never
          "Speaker 1". details = what THEY said or asked for, under 12 words.
  topic: at most ONE, 1-3 words: the subject of the main conversation.
Rules:
- Each idea/task appears once. details under 15 words, or omit. Do not restate the title.
- For tasks and events with a known day or time, set due_at from the calendar above; otherwise null.
  Keep the day words that were said for that item in its details ("by Friday", "tomorrow at 10").
- said: for every item, copy the exact words from the transcript it comes from (max 12 words, as written,
  in the transcript's own language). Items you can't point to in the transcript must not be returned.
- Return an empty items list if nothing is worth remembering. Never invent anything.

Transcript:
"""${tagged}"""`;

  const text = await generate({ prompt, system: EXTRACT_SHAPE, schema: EXTRACT_SCHEMA });
  return normalize(JSON.parse(text));
}

const EXTRACT_SHAPE =
  'Reply with JSON only, shaped exactly as {"summary": string, "side": [{"id": number, "summary": string}], "items": [{"kind": "task"|"idea"|"person"|"topic"|"event"|"decision", "title": string, "details": string, "due_at": string|null, "said": string, "owed": "me"|"them"|null, "who": string|null}]}.';

const EXTRACT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    side: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, summary: { type: 'STRING' } }, required: ['id', 'summary'] },
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['task', 'idea', 'person', 'topic', 'event', 'decision'] },
          owed: { type: 'STRING', enum: ['me', 'them'], nullable: true },
          who: { type: 'STRING', nullable: true },
          title: { type: 'STRING' },
          details: { type: 'STRING' },
          due_at: { type: 'STRING', nullable: true },
          said: { type: 'STRING' },
        },
        required: ['kind', 'title', 'said'],
      },
    },
  },
  required: ['summary', 'items'],
};

const KINDS = new Set(['task', 'idea', 'person', 'topic', 'event', 'decision']);

function normalize(parsed: Partial<Extracted>): Extracted {
  const clean = (Array.isArray(parsed.items) ? parsed.items : [])
    .filter((i) => i && KINDS.has(i.kind) && typeof i.title === 'string' && i.title.trim())
    .map((i) => ({ ...i, title: i.title.trim(), due_at: i.due_at && !isNaN(Date.parse(i.due_at)) ? i.due_at : null }));

  // Merge repeats the model still produces: same person under spelling variants, same idea twice.
  const items: Extracted['items'] = [];
  for (const item of clean) {
    const twin = items.find((x) =>
      x.kind === item.kind && (item.kind === 'person' ? sameName(x.title, item.title) : key(x.title) === key(item.title)),
    );
    if (!twin) items.push(item);
    else if (item.details && !twin.details?.includes(item.details)) {
      twin.details = twin.details ? `${twin.details}; ${item.details}` : item.details;
    }
  }
  const side = (Array.isArray(parsed.side) ? parsed.side : [])
    .filter((x) => x && Number.isInteger(x.id) && typeof x.summary === 'string' && x.summary.trim())
    .map((x) => ({ id: x.id, summary: x.summary.trim() }));
  return { summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '', side, items };
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Shahzad" ~ "Shehzad" ~ "shahzad." : same letters, or one edit apart for names of 5+ letters. */
function sameName(a: string, b: string): boolean {
  const x = key(a), y = key(b);
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 5 || Math.abs(x.length - y.length) > 1) return false;
  return editDistance(x, y) <= 1;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * Delete the recording that held the command and, for "the last N minutes", every moment of the
 * user's that started in the N minutes before the command ended. Memories, audio and the day
 * summaries that could mention them go too (summaries are re-written when the day is opened).
 */
async function forgetFor(
  // deno-lint-ignore no-explicit-any
  admin: any,
  userId: string,
  seg: { id: string; audio_path: string | null; started_at: string; ended_at: string },
  command: ReturnType<typeof findForgetCommand> & object,
): Promise<number> {
  let targets: { id: string; audio_path: string | null; started_at: string }[] = [seg];
  if (command.scope === 'window') {
    const since = new Date(new Date(seg.ended_at).getTime() - command.minutes * 60_000).toISOString();
    const { data, error } = await admin
      .from('segments')
      .select('id, audio_path, started_at')
      .eq('user_id', userId)
      .gte('started_at', since)
      .lte('started_at', seg.ended_at);
    if (error) throw new Error(`Finding moments to forget failed: ${error.message}`);
    targets = [seg, ...(data ?? []).filter((x: { id: string }) => x.id !== seg.id)];
  }
  const ids = targets.map((t) => t.id);
  const audio = targets.flatMap((t) => (t.audio_path ? [t.audio_path] : []));
  // The server doesn't know the phone's time zone, so drop the summary of the UTC day and both
  // neighbours; past days rewrite their summary automatically next time they're opened.
  const days = new Set<string>();
  for (const t of targets) {
    for (const d of [-1, 0, 1]) days.add(new Date(Date.parse(t.started_at) + d * 86_400_000).toISOString().slice(0, 10));
  }
  const mem = await admin.from('memories').delete().eq('user_id', userId).in('segment_id', ids);
  if (mem.error) throw new Error(mem.error.message);
  if (audio.length) await admin.storage.from('audio').remove(audio);
  const del = await admin.from('segments').delete().eq('user_id', userId).in('id', ids);
  if (del.error) throw new Error(del.error.message);
  await admin.from('digests').delete().eq('user_id', userId).in('day', [...days]);
  console.log('forgot by voice', ids.length, command);
  return ids.length;
}

/** The owner's voice sample from Settings, if they recorded one ({user}/voice.m4a or .webm). */
// deno-lint-ignore no-explicit-any
async function loadVoice(admin: any, userId: string): Promise<VoiceSample | null> {
  for (const file of ['voice.m4a', 'voice.webm']) {
    try {
      const { data } = await admin.storage.from('audio').download(`${userId}/${file}`);
      if (data && data.size > 0) return await voiceSample(data, file);
    } catch {
      // no sample: speakers are labelled as before
    }
  }
  return null;
}

/** The people this owner has been heard talking about most, so their names are spelled right. */
// deno-lint-ignore no-explicit-any
async function loadVocab(admin: any, userId: string): Promise<string[]> {
  try {
    const { data } = await admin.from('memories').select('title').eq('user_id', userId).eq('kind', 'person')
      .order('created_at', { ascending: false }).limit(300);
    return topPeople((data ?? []).map((p: { title: string }) => p.title));
  } catch (e) {
    console.warn('vocab load failed', e instanceof Error ? e.message : e);
    return []; // never block listening on this
  }
}

/**
 * Who owes a task. When voices were separated but none is the owner's ("Me"), there is no voice sample,
 * so "I'll call him" could be anyone: mark it unknown rather than guess it's the owner's.
 */
function ownerOf(owed: string | null | undefined, heard: Heard | null): 'me' | 'them' | 'unknown' | null {
  if (owed !== 'me' && owed !== 'them') return null;
  const speakers = new Set(heard?.utterances.map((u) => u.speaker) ?? []);
  const hasMe = heard?.utterances.some((u) => /^me$/i.test(u.speaker)) ?? false;
  if (heard && speakers.size >= 2 && !hasMe) return 'unknown';
  return owed;
}

type Draft = { kind: string; title: string; said: string; draft: Record<string, unknown> };
const ACTION_KINDS = new Set(['email', 'message', 'calendar', 'task', 'computer', 'other']);

/**
 * Turn the owner's spoken requests into drafts they can approve. Uses today's people (with what was
 * said about them) so "email the founders I met today" can name them. Never sends anything itself.
 */
async function draftActions(
  // deno-lint-ignore no-explicit-any
  admin: any, userId: string, asks: string[], transcript: string, startedAt: string,
): Promise<Draft[]> {
  const dayStart = new Date(Date.parse(startedAt) - 18 * 3600_000).toISOString();
  const { data: people } = await admin.from('memories').select('title, details').eq('user_id', userId)
    .eq('kind', 'person').gte('created_at', dayStart).limit(30);
  const met = (people ?? []).map((p: { title: string; details: string | null }) => `- ${p.title}${p.details ? `: ${p.details}` : ''}`).join('\n');

  const prompt = `The owner asked their assistant Dot to do things. Draft each request so the owner can approve it with one tap.
Recording started at ${startedAt}.
People the owner met or talked about in the last day:
${met || '(none recorded)'}

Requests (owner's exact words):
${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}

Conversation around them:
"""${transcript.slice(0, 6000)}"""

For each request return:
- kind: email | message | calendar | task | computer (something to do on their laptop or a website, for their
  coding agent) | other.
- title: one short line for the approval card ("Email Sara and Omar a follow-up").
- said: the request, copied from the list above.
- to: names (and emails if they were said) of who it goes to, or [].
- subject, body: for email/message, a short, warm, specific draft in the owner's voice, using what was said.
  Never invent facts, prices or promises. Sign off with no name.
- when: ISO time for calendar items if a time was said, else null. where: place if said.
- steps: for computer/other, 1-4 plain steps the agent should take.
Skip a request only if it is not something to do. Never invent recipients who were not mentioned.`;

  const text = await generate({
    prompt,
    system: 'Reply with JSON only: {"actions": [{"kind": string, "title": string, "said": string, "to": [string], "subject": string, "body": string, "when": string|null, "where": string, "steps": [string]}]}.',
    schema: {
      type: 'OBJECT',
      properties: {
        actions: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              kind: { type: 'STRING', enum: [...ACTION_KINDS] }, title: { type: 'STRING' }, said: { type: 'STRING' },
              to: { type: 'ARRAY', items: { type: 'STRING' } }, subject: { type: 'STRING' }, body: { type: 'STRING' },
              when: { type: 'STRING', nullable: true }, where: { type: 'STRING' }, steps: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['kind', 'title', 'said'],
          },
        },
      },
      required: ['actions'],
    },
  });
  const parsed = JSON.parse(text) as { actions?: Record<string, unknown>[] };
  return (parsed.actions ?? [])
    .filter((a) => ACTION_KINDS.has(String(a.kind)) && typeof a.title === 'string' && a.title.trim())
    .slice(0, 5)
    .map((a) => ({
      kind: String(a.kind),
      title: String(a.title).trim(),
      said: String(a.said ?? '').trim() || asks[0],
      draft: {
        to: Array.isArray(a.to) ? a.to : [],
        subject: a.subject ?? '', body: a.body ?? '',
        when: a.when && !isNaN(Date.parse(String(a.when))) ? a.when : null,
        where: a.where ?? '', steps: Array.isArray(a.steps) ? a.steps : [],
      },
    }));
}
