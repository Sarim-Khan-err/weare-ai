// Supabase Edge Function: process-segment
// POST { segment_id } with the user's auth header.
// audio -> Whisper (Groq) -> transcript -> Gemini extraction + embeddings -> rows -> delete audio.
//
// Secrets (set in Supabase dashboard -> Edge Functions -> Secrets):
//   GROQ_API_KEY, GEMINI_API_KEY
// Optional overrides: WHISPER_MODEL, GEMINI_MODEL, EMBED_MODEL, GROQ_LLM_MODEL (fallback extractor)
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

const WHISPER_MODEL = Deno.env.get('WHISPER_MODEL') ?? 'whisper-large-v3';
// Google retires model names for new keys; override with the GEMINI_MODEL secret without redeploying.
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.8-flash';
const EMBED_MODEL = Deno.env.get('EMBED_MODEL') ?? 'gemini-embedding-001';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Extracted = {
  summary: string;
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
      .select('id, user_id, audio_path, started_at, status, transcript')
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

    // 2. Transcribe (reuse an earlier transcript when retrying a failed run).
    let transcript: string = seg.transcript ?? '';
    if (!transcript) {
      const { data: audio, error: dlErr } = await admin.storage.from('audio').download(seg.audio_path!);
      if (dlErr || !audio) throw new Error(`Download failed: ${dlErr?.message}`);
      transcript = await transcribe(audio, seg.audio_path!.split('/').pop()!);
    }

    if (!transcript.trim()) {
      // Silence or noise: nothing worth remembering.
      if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
      await admin.from('segments').update({ status: 'extracted', transcript: '', audio_path: null }).eq('id', seg.id);
      return json({ ok: true, empty: true });
    }

    await admin.from('segments').update({ status: 'transcribed', transcript }).eq('id', seg.id);

    // 3. Understand.
    const extracted = await extract(transcript, seg.started_at);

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
      .update({ status: 'extracted', embedding: segEmbedding, audio_path: null, summary: extracted.summary })
      .eq('id', seg.id);

    return json({ ok: true, items: extracted.items.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('process-segment', segmentId, message);
    if (segmentId) await admin.from('segments').update({ status: 'failed' }).eq('id', segmentId);
    return json({ error: message }, 500);
  }
});

async function transcribe(audio: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', WHISPER_MODEL);
  form.append('response_format', 'json');
  // No language set: Whisper auto-detects, which handles Urdu-English code-switching best.
  const res = await fetchRetry('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Whisper ${res.status}: ${await res.text()}`);
  return (await res.json()).text ?? '';
}

async function extract(transcript: string, startedAt: string): Promise<Extracted> {
  const prompt = `You are the memory of the person speaking. The recording started at ${startedAt}.
Speech may mix Urdu and English. Write everything in clear English.
From the transcript, return:
- summary: 1-2 short sentences (max 35 words) a person would write in their own journal. Plain, specific, no filler
  like "The team discussed". When you can tell who said something, name them: "Shahzad suggested Urdu summaries;
  Othman wants both dark and light modes." If speakers can't be told apart, don't guess.
- items: only what is worth remembering later. Quality over quantity: usually 2-5 items, never more than 6.
  task: something someone promised or needs to do. Title starts with a verb ("Send Ali the deck").
  event: a meeting, deadline or plan with a time.
  idea: a new idea or suggestion. Title is the idea itself, under 8 words.
  person: each person ONCE, even if their name is spelled or pronounced differently (Shahzad/Shehzad = one person).
          title = their name only. details = what THEY said or asked for, in their voice's substance,
          under 12 words ("Suggested adding Urdu summaries"). Combine everything one person said into that one item.
  topic: at most ONE, 1-3 words, only if the conversation had a clear subject not already covered.
Rules:
- Each idea/task appears once. Who said it lives in the person item, not repeated as extra items.
- details: under 15 words, or omit. Do not restate the title.
- For tasks and events with a known time, set due_at as ISO 8601; otherwise null.
- Return an empty items list if nothing is worth remembering. Never invent anything.

Transcript:
"""${transcript}"""`;

  try {
    return normalize(await extractGemini(prompt));
  } catch (e) {
    // Free Gemini is often overloaded (503). Fall back to Groq so the moment still gets understood.
    console.warn('gemini extract failed, falling back to groq:', e instanceof Error ? e.message : e);
    return normalize(await extractGroq(prompt));
  }
}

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
  return { summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '', items };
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

/** Preferred Groq chat models, best first. Groq retires names, so we pick from what the key can see. */
const GROQ_PREFERRED = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];

async function pickGroqModel(): Promise<string> {
  const override = Deno.env.get('GROQ_LLM_MODEL');
  if (override) return override;
  const res = await fetchRetry('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}` },
  });
  if (!res.ok) throw new Error(`Groq models ${res.status}: ${await res.text()}`);
  const ids: string[] = ((await res.json()).data ?? []).map((m: { id: string }) => m.id);
  const chosen = GROQ_PREFERRED.find((id) => ids.includes(id))
    ?? ids.find((id) => !/whisper|tts|guard|distil/i.test(id));
  if (!chosen) throw new Error('No Groq chat model available');
  return chosen;
}

async function extractGroq(prompt: string): Promise<Partial<Extracted>> {
  const model = await pickGroqModel();
  const res = await fetchRetry('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Reply with JSON only, shaped exactly as {"summary": string, "items": [{"kind": "task"|"idea"|"person"|"topic"|"event", "title": string, "details": string, "due_at": string|null}]}.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${model} ${res.status}: ${await res.text()}`);
  console.log('extracted with groq model', model);
  return JSON.parse((await res.json()).choices?.[0]?.message?.content ?? '{}');
}

async function extractGemini(prompt: string): Promise<Partial<Extracted>> {
  const res = await fetchRetry(`${GEMINI}/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            summary: { type: 'STRING' },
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
        },
      },
    }),
  }, 2);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const text = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  return JSON.parse(text);
}

async function embed(texts: string[]): Promise<number[][]> {
  const res = await fetchRetry(`${GEMINI}/${EMBED_MODEL}:batchEmbedContents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text }] },
        outputDimensionality: 768, // matches vector(768) in the schema
      })),
    }),
  });
  if (!res.ok) throw new Error(`Embeddings ${res.status}: ${await res.text()}`);
  return ((await res.json()).embeddings ?? []).map((e: { values: number[] }) => e.values);
}

/**
 * fetch with retries for temporary provider errors (rate limits, overloads).
 * Free tiers return 429/503 at busy times; waiting a few seconds usually succeeds.
 */
async function fetchRetry(url: string, init: RequestInit, attempts = 4): Promise<Response> {
  let res: Response | undefined;
  for (let i = 0; i < attempts; i++) {
    res = await fetch(url, init);
    if (![429, 500, 502, 503, 504].includes(res.status)) return res;
    if (i < attempts - 1) {
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i)); // 1.5s, 3s, 6s
    }
  }
  return res!;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
