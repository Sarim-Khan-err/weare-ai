// Supabase Edge Function: process-segment
// POST { segment_id } with the user's auth header.
// audio -> Gemini listens (speakers, who to, setting, separate conversations); Whisper if Gemini fails
// -> extraction + embeddings -> rows -> delete audio.
//
// Secrets and model overrides: see ../_shared/ai.ts.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, embed, generate, json, listen, scriptOf, transcribe, type Heard } from '../_shared/ai.ts';

type Extracted = {
  summary: string;
  side: { id: number; summary: string }[];
  items: { kind: 'task' | 'idea' | 'person' | 'topic' | 'event'; title: string; details?: string; due_at?: string | null }[];
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let segmentId: string | undefined;

  try {
    // 1. Who is calling? Only the owner may process their segment.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);
    const userId = userData.user.id;

    ({ segment_id: segmentId } = await req.json());
    const { data: seg, error: segErr } = await admin
      .from('segments')
      .select('id, user_id, audio_path, started_at, status, transcript, speaker_labels, scene, threads')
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
      try {
        heard = await listen(audio, name);
        transcript = scriptOf(heard.utterances);
      } catch (e) {
        // Gemini busy or over its free limit: plain text without speakers is better than nothing.
        console.warn('listen failed, using whisper', seg.id, e instanceof Error ? e.message : e);
        heard = null;
        transcript = await transcribe(audio, name);
      }
    }

    // Silence or noise: Whisper often returns a stray word or two ("Okay.", "Thank you.")
    // for near-silent audio. Under 3 words there is nothing worth remembering.
    if (transcript.trim().split(/\s+/).filter(Boolean).length < 3) {
      if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
      await admin.from('segments').update({ status: 'extracted', transcript: '', audio_path: null }).eq('id', seg.id);
      return json({ ok: true, empty: true });
    }

    await admin
      .from('segments')
      .update({
        status: 'transcribed', transcript,
        speaker_labels: heard?.utterances ?? null, scene: heard?.scene ?? null, threads: heard?.threads ?? null,
      })
      .eq('id', seg.id);

    // 3. Understand.
    const extracted = await extract(transcript, seg.started_at, heard);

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
          embedding: itemEmbeddings[idx] ?? null,
        })),
      );
      if (memErr) throw new Error(`Saving memories failed: ${memErr.message}`);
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

    return json({ ok: true, items: extracted.items.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('process-segment', segmentId, message);
    if (segmentId) await admin.from('segments').update({ status: 'failed' }).eq('id', segmentId);
    return json({ error: message }, 500);
  }
});

async function extract(transcript: string, startedAt: string, heard: Heard | null): Promise<Extracted> {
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
${context}
Speech may mix Urdu and English. Write everything in clear English.
Return:
- summary: the MAIN conversation only, 1-2 short sentences (max 35 words), as the owner would journal it. Plain,
  specific, no filler. Name who said what when known ("The teacher explained recursion; the quiz is on Friday.").
  Never mix side talk into this summary.
- side: for each side conversation, {id, summary} with one sentence (max 20 words) of what was said and by whom.
- items: only what is worth remembering later, from any conversation. Usually 2-5, never more than 6.
  task: something someone promised or needs to do. Title starts with a verb ("Send Ali the deck").
  event: a meeting, deadline, exam or plan with a time.
  idea: a new idea or suggestion. Title is the idea itself, under 8 words.
  person: each NAMED person ONCE (Shahzad/Shehzad = one). title = their name or role ("Teacher"); never
          "Speaker 1". details = what THEY said or asked for, under 12 words.
  topic: at most ONE, 1-3 words: the subject of the main conversation.
Rules:
- Each idea/task appears once. details under 15 words, or omit. Do not restate the title.
- For tasks and events with a known time, set due_at as ISO 8601; otherwise null.
- Return an empty items list if nothing is worth remembering. Never invent anything.

Transcript:
"""${tagged}"""`;

  const text = await generate({ prompt, system: EXTRACT_SHAPE, schema: EXTRACT_SCHEMA });
  return normalize(JSON.parse(text));
}

const EXTRACT_SHAPE =
  'Reply with JSON only, shaped exactly as {"summary": string, "side": [{"id": number, "summary": string}], "items": [{"kind": "task"|"idea"|"person"|"topic"|"event", "title": string, "details": string, "due_at": string|null}]}.';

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
          kind: { type: 'STRING', enum: ['task', 'idea', 'person', 'topic', 'event'] },
          title: { type: 'STRING' },
          details: { type: 'STRING' },
          due_at: { type: 'STRING', nullable: true },
        },
        required: ['kind', 'title'],
      },
    },
  },
  required: ['summary', 'items'],
};

const KINDS = new Set(['task', 'idea', 'person', 'topic', 'event']);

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
