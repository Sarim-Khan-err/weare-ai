import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { vocabHint, whisperNames } from "./vocab.ts";

// Shared AI + HTTP helpers for Dot AI edge functions.
//
// Secrets: GROQ_API_KEY, GEMINI_API_KEY.
// Optional overrides (no redeploy needed): WHISPER_MODEL, GEMINI_MODELS, EMBED_MODEL, GROQ_LLM_MODELS, LLM_FIRST (groq|gemini).

const WHISPER_MODEL = Deno.env.get('WHISPER_MODEL') ?? 'whisper-large-v3';
// Gemini models to use, best first. Each has its OWN free-tier quota, so when one says "quota exceeded"
// (429) Dot moves on to the next instead of losing speaker labels for the rest of the day.
// Override with the GEMINI_MODELS secret (comma-separated) or GEMINI_MODEL (one, tried first).
// 2026-12-11: gemini-3.8-flash hung on this key; 3.6-flash ran out of daily quota after ~30 recordings.
const GEMINI_MODELS = [
  ...(Deno.env.get('GEMINI_MODEL') ? [Deno.env.get('GEMINI_MODEL')!] : []),
  ...(Deno.env.get('GEMINI_MODELS') ?? 'gemini-3.6-flash,gemini-3-flash-preview,gemini-3.5-flash,gemini-flash-latest,gemini-3.5-flash-lite,gemini-flash-lite-latest')
    .split(',').map((m) => m.trim()).filter(Boolean),
].filter((m, i, all) => all.indexOf(m) === i);
const EMBED_MODEL = Deno.env.get('EMBED_MODEL') ?? 'gemini-embedding-001';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROQ = 'https://api.groq.com/openai/v1';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const TEMPORARY = [429, 500, 502, 503, 504];

/**
 * fetch with retries for temporary provider errors (rate limits, overloads).
 * Free tiers return 429/503 at busy times; waiting a few seconds usually succeeds.
 * `headersTimeoutMs` caps the wait for the response to START (not the body, so streams can run long).
 */
export async function fetchRetry(
  url: string,
  init: RequestInit,
  attempts = 4,
  headersTimeoutMs?: number,
): Promise<Response> {
  let res: Response | undefined;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = headersTimeoutMs ? setTimeout(() => ctrl.abort(), headersTimeoutMs) : undefined;
    try {
      res = await fetch(url, { ...init, signal: ctrl.signal });
    } catch (e) {
      if (ctrl.signal.aborted) throw new Error(`Timed out after ${headersTimeoutMs}ms`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
    if (!TEMPORARY.includes(res.status)) return res;
    if (i < attempts - 1) {
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i)); // 1.5s, 3s, 6s
    }
  }
  return res!;
}

// ---- Which Gemini models are usable right now (per-model circuit breaker).
// A 429 means that model's quota is used up: skip it for an hour (daily quotas reset at midnight Pacific).
// Overload (503) or a timeout: skip it for 2 minutes. State lives per function instance, which is enough:
// warm instances serve most requests.
const restingUntil = new Map<string, number>();

function rest(model: string, status: number | 'timeout' | 'network') {
  const ms = status === 429 ? 60 * 60_000 : 2 * 60_000;
  restingUntil.set(model, Date.now() + ms);
  console.warn(`gemini ${model} unavailable (${status}); skipping it for ${ms / 60_000} min`);
}

const readyModels = () => GEMINI_MODELS.filter((m) => (restingUntil.get(m) ?? 0) <= Date.now());

/**
 * Call Gemini with the first model that answers. `path` is the method after the model name
 * (":generateContent"). Returns the response and the model that gave it. Throws when every model
 * is resting or failing, so callers fall back to Groq/Whisper.
 */
async function geminiCall(path: string, init: RequestInit, timeoutMs: number): Promise<{ res: Response; model: string }> {
  const models = readyModels();
  if (!models.length) throw new Error('Every Gemini model is resting (quota or overload)');
  let last = '';
  for (const model of models) {
    try {
      const res = await fetchRetry(`${GEMINI}/${model}${path}`, init, 1, timeoutMs);
      if (res.ok) return { res, model };
      last = `Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`;
      if (TEMPORARY.includes(res.status) || res.status === 404) rest(model, res.status);
      else throw new Error(last); // a bad request won't get better on another model
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.startsWith('Gemini ')) throw e;
      rest(model, msg.startsWith('Timed out') ? 'timeout' : 'network');
      last = `Gemini ${model}: ${msg}`;
    }
  }
  throw new Error(last || 'Gemini unavailable');
}

const groqAuth = () => ({ Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}` });
const geminiAuth = () => ({ 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! });

/**
 * Whisper via Groq, returning Latin script only: English, with any Urdu as Roman Urdu.
 * Language is left on auto-detect (forcing 'en' would translate Urdu away), but a Latin-script
 * prompt steers Whisper, and anything still in Urdu script is transliterated afterwards.
 */
export async function transcribe(audio: Blob, filename: string, vocab: string[] = []): Promise<string> {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', WHISPER_MODEL);
  form.append('response_format', 'json');
  // Style hint: Whisper continues in the script and register of its prompt.
  // Names in the prompt are the documented way to get Whisper to spell them right.
  const names = ` ${whisperNames(vocab)}.`;
  form.append('prompt', `Okay, so kal meeting hai with Ali. Haan, I will send the deck tomorrow, theek hai?${names}`);
  const res = await fetchRetry(`${GROQ}/audio/transcriptions`, { method: 'POST', headers: groqAuth(), body: form });
  if (!res.ok) throw new Error(`Whisper ${res.status}: ${await res.text()}`);
  const text: string = ((await res.json()).text ?? '').trim();
  return hasNonLatinScript(text) ? await toLatinScript(text, vocab) : text;
}

/** Arabic/Urdu script (with Urdu-specific letters) and Devanagari: Whisper often writes spoken Urdu as Hindi. */
const NON_LATIN = /[ऀ-ॿ؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const hasNonLatinScript = (s: string) => NON_LATIN.test(s);

export async function toLatinScript(text: string, vocab: string[] = []): Promise<string> {
  try {
    const out = await generate({
      temperature: 0,
      system:
        'You rewrite speech transcripts into Latin script. If the speaker was speaking English, output it as English. ' +
        'Words that are genuinely Urdu become Roman Urdu (e.g. "kya haal hai", "theek hai"). Keep the meaning and wording; ' +
        'do not translate Urdu into English, do not summarise, do not add anything. Output only the rewritten transcript.' +
        ` ${vocabHint(vocab)}`,
      prompt: text,
    });
    const clean = out.trim();
    return clean && !hasNonLatinScript(clean) ? clean : text;
  } catch (e) {
    console.warn('latin rewrite failed:', e instanceof Error ? e.message : e);
    return text; // better an Urdu-script transcript than none
  }
}

/**
 * 768-dim embeddings (matches vector(768) in the schema).
 * `fast`: for someone waiting (Ask) — one try, 3s limit, skipped while Gemini is busy.
 * Default: background work (processing a moment) — patient retries.
 */
export async function embed(texts: string[], { fast = false } = {}): Promise<number[][]> {
  const url = `${GEMINI}/${EMBED_MODEL}:batchEmbedContents`;
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...geminiAuth() },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text }] },
        outputDimensionality: 768,
      })),
    }),
  };
  const res = await fetchRetry(url, init, fast ? 1 : 4, fast ? 3000 : 15000);
  if (!res.ok) throw new Error(`Embeddings ${res.status}: ${await res.text()}`);
  return ((await res.json()).embeddings ?? []).map((e: { values: number[] }) => e.values);
}

type GenerateOptions = {
  prompt: string;
  /** Extra instruction for the fallback model, e.g. the exact JSON shape (Gemini gets `schema`). */
  system?: string;
  /** Gemini response schema; when set, both providers return JSON. */
  schema?: unknown;
  temperature?: number;
};

/** Which provider answers text first. Groq's free tier is generous, so Gemini's free quota is kept for listening. */
const groqFirst = () => (Deno.env.get('LLM_FIRST') ?? 'groq') !== 'gemini';

/**
 * Generate text (or JSON when `schema` is set). Groq first (rotating its models), then Gemini;
 * set LLM_FIRST=gemini to swap the order.
 */
export async function generate(opts: GenerateOptions): Promise<string> {
  const [first, second] = groqFirst() ? [generateGroq, generateGemini] : [generateGemini, generateGroq];
  try {
    return await first(opts);
  } catch (e) {
    console.warn('text model failed, trying the other provider:', e instanceof Error ? e.message : e);
    return await second(opts);
  }
}

/**
 * Stream generated text as chunks. Groq first, then Gemini, falling back only if the first fails
 * before sending anything. A failure mid-stream is thrown.
 */
export async function* generateStream(opts: GenerateOptions): AsyncGenerator<string> {
  if (groqFirst()) {
    let res: Response;
    try {
      res = await groqOpen(opts, true);
    } catch (e) {
      console.warn('groq stream failed, falling back to gemini:', e instanceof Error ? e.message : e);
      yield* geminiStream(opts);
      return;
    }
    yield* groqChunks(res);
    return;
  }
  try {
    yield* geminiStream(opts);
  } catch (e) {
    console.warn('gemini stream failed, falling back to groq:', e instanceof Error ? e.message : e);
    yield* groqChunks(await groqOpen(opts, true));
  }
}

async function* geminiStream(opts: GenerateOptions): AsyncGenerator<string> {
  const { res } = await geminiCall(
    ':streamGenerateContent?alt=sse',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...geminiAuth() },
      body: JSON.stringify({
        ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
        contents: [{ parts: [{ text: opts.prompt }] }],
        generationConfig: { temperature: opts.temperature ?? 0.2 },
      }),
    },
    15000, // 3.6-flash thinks before its first token
  );
  for await (const data of sseData(res)) {
    const text = JSON.parse(data).candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text === 'string' && text) yield text;
  }
}

async function* groqChunks(res: Response): AsyncGenerator<string> {
  for await (const data of sseData(res)) {
    if (data === '[DONE]') return;
    const text = JSON.parse(data).choices?.[0]?.delta?.content;
    if (typeof text === 'string' && text) yield text;
  }
}

/** Yields the payload of each `data:` line of a server-sent-events response. */
async function* sseData(res: Response): AsyncGenerator<string> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  const last = buffer.trim();
  if (last.startsWith('data:')) yield last.slice(5).trim();
}

async function generateGemini({ prompt, system, schema, temperature = 0.2 }: GenerateOptions): Promise<string> {
  const { res, model } = await geminiCall(
    ':generateContent',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...geminiAuth() },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
        },
      }),
    },
    25000, // non-streamed calls (extraction) return the whole answer, so allow longer
  );
  const body = await res.json();
  logUsage('generate', body.usageMetadata, undefined, model);
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Gemini returned no text');
  return text;
}

/**
 * One log line per Gemini call with its token counts, so cost per user is measured, not guessed:
 *   usage {"step":"listen","model":"...","audio":1920,"text":800,"out":350}
 * Sum them with `supabase logs --search usage` (see docs/cost.md).
 */
// deno-lint-ignore no-explicit-any
export function logUsage(step: string, u: any, seconds?: number, model = GEMINI_MODELS[0]) {
  if (!u) return;
  // deno-lint-ignore no-explicit-any
  const byMode = (mode: string) => (u.promptTokensDetails ?? []).find((d: any) => d.modality === mode)?.tokenCount ?? 0;
  console.log('usage', JSON.stringify({
    step, model, audio: byMode('AUDIO'), text: byMode('TEXT') || (u.promptTokenCount ?? 0) - byMode('AUDIO'),
    out: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), ...(seconds ? { seconds } : {}),
  }));
}

/** Groq chat models, best first. Each has its own free per-minute and per-day limits, so we rotate. */
const GROQ_MODELS = (Deno.env.get('GROQ_LLM_MODELS') ?? Deno.env.get('GROQ_LLM_MODEL') ??
  'openai/gpt-oss-120b,llama-3.3-70b-versatile,openai/gpt-oss-20b,meta-llama/llama-4-scout-17b-16e-instruct,llama-3.1-8b-instant')
  .split(',').map((m) => m.trim()).filter(Boolean);
const groqResting = new Map<string, number>();

/** Rest a Groq model: until its retry-after when given (per-minute limits), else 1 hour for 429, 2 min otherwise. */
function restGroq(model: string, status: number | string, retryAfter?: string | null) {
  const secs = Number(retryAfter);
  const ms = Number.isFinite(secs) && secs > 0 ? Math.min(secs * 1000 + 500, 60 * 60_000) : status === 429 ? 60 * 60_000 : 2 * 60_000;
  groqResting.set(model, Date.now() + ms);
  console.warn(`groq ${model} unavailable (${status}); skipping it for ${Math.round(ms / 1000)}s`);
}

/** Open a Groq chat completion with the first model that answers. */
async function groqOpen({ prompt, system, schema, temperature = 0.2 }: GenerateOptions, stream = false): Promise<Response> {
  const models = GROQ_MODELS.filter((m) => (groqResting.get(m) ?? 0) <= Date.now());
  if (!models.length) throw new Error('Every Groq model is resting (rate limit)');
  // Groq's JSON mode does not take a schema, so describe it in the system message.
  const sys = [system, schema ? `Reply with only JSON matching this JSON schema:\n${JSON.stringify(schema)}` : '']
    .filter(Boolean).join('\n\n');
  let last = '';
  for (const model of models) {
    try {
      const res = await fetchRetry(`${GROQ}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...groqAuth() },
        body: JSON.stringify({
          model,
          temperature,
          ...(stream ? { stream: true } : {}),
          ...(schema ? { response_format: { type: 'json_object' } } : {}),
          messages: [...(sys ? [{ role: 'system', content: sys }] : []), { role: 'user', content: prompt }],
        }),
      }, 1, 20000);
      if (res.ok) {
        console.log('generated with groq model', model);
        return res;
      }
      last = `Groq ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`;
      if (TEMPORARY.includes(res.status) || res.status === 404 || res.status === 413) {
        restGroq(model, res.status, res.headers.get('retry-after'));
      } else if (res.status !== 400) throw new Error(last); // 400 can be one model rejecting JSON mode: try the next
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.startsWith('Groq ')) throw e;
      restGroq(model, msg.startsWith('Timed out') ? 'timeout' : 'network');
      last = `Groq ${model}: ${msg}`;
    }
  }
  throw new Error(last || 'Groq unavailable');
}

async function generateGroq(opts: GenerateOptions): Promise<string> {
  const res = await groqOpen(opts);
  const text = (await res.json()).choices?.[0]?.message?.content;
  if (typeof text !== 'string') throw new Error('Groq returned no text');
  return text;
}

// ---- Listening: speakers, who they talk to, the setting, and separate conversations.

export type Utterance = { speaker: string; to: string; text: string; at: string; thread: number };
export type Thread = { id: number; title: string; main: boolean };
export type Scene = { kind: string; place: string; note: string };
export type Heard = { scene: Scene; threads: Thread[]; utterances: Utterance[] };

const SCENES = ['lecture', 'conversation', 'meeting', 'call', 'media', 'alone', 'other'];

const LISTEN_PROMPT = `Listen to this recording from a phone that the owner carries all day. Work out who is speaking,
to whom, where this is, and which separate conversations are happening.

Speakers:
- Give each distinct voice one stable label. Use a real name only if someone is called by it in the recording
  ("Ali, pass the notes" -> the person who answers or is addressed is Ali). Otherwise "Speaker 1", "Speaker 2"...
- In a lecture or class, the person teaching is "Teacher" (or "Teacher (Name)" once their name is heard).
- Never merge two voices into one label. If unsure whether two lines are the same voice, keep them separate.
- Anything coming from a TV, radio, video, podcast, song or announcement speaker is labelled "Media" (or
  "Media (news)", "Media (song)"...), never a person's name, even when a person is talking on it. A real
  phone or video call with the owner is NOT media: label the other side as a person.

to: who the line is said to: "everyone" (a class or group), a speaker label, or "unknown".

Threads (conversations): the main thing happening is thread 0 (e.g. the lecture). Side talk that is not part of it,
like friends whispering during class, is its own thread (1, 2...). A thread has a short title (max 6 words).

scene.kind: one of ${SCENES.join(', ')}. scene.place: where it seems to be, short ("classroom", "car", "cafe"),
or "" if unclear. scene.note: anything about the surroundings worth remembering, under 12 words, or "".

The owner's AI assistant is called Dot. When anyone speaks to it ("Hey Dot, ...", "Dot, forget that"), keep those
words exactly, including "Hey Dot" or "Dot," at the start, and set to: "Dot". Never drop or reword them.
Only do this when the word "Dot" is clearly spoken as a name at the start. Never add "Hey Dot" or "Dot," to a line
where it was not said. The ordinary word "dot" inside a sentence ("a red dot on the map", "example dot com") is not
the assistant: keep it as said, and that line is not to Dot.

Text rules: write each line as spoken, in Latin script only. English stays English; Urdu is written as Roman Urdu
("theek hai, kal milte hain"). Never use Urdu/Arabic script. Skip noise, music lyrics and filler. "at" is mm:ss.
If nobody speaks, return empty utterances.`;

const LISTEN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    scene: {
      type: 'OBJECT',
      properties: { kind: { type: 'STRING', enum: SCENES }, place: { type: 'STRING' }, note: { type: 'STRING' } },
      required: ['kind', 'place', 'note'],
    },
    threads: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'INTEGER' }, title: { type: 'STRING' } },
        required: ['id', 'title'],
      },
    },
    utterances: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          at: { type: 'STRING' },
          speaker: { type: 'STRING' },
          to: { type: 'STRING' },
          thread: { type: 'INTEGER' },
          text: { type: 'STRING' },
        },
        required: ['at', 'speaker', 'to', 'thread', 'text'],
      },
    },
  },
  required: ['scene', 'threads', 'utterances'],
};

/** With a voice sample: the model also says which label is the owner's voice, decided after labelling. */
const LISTEN_SCHEMA_OWNER = {
  ...LISTEN_SCHEMA,
  properties: {
    ...LISTEN_SCHEMA.properties,
    owner_voice: { type: 'STRING' },
    owner_match: { type: 'STRING', enum: ['certain', 'likely', 'unsure', 'none'] },
  },
  required: [...LISTEN_SCHEMA.required, 'owner_voice', 'owner_match'],
};

const AUDIO_TYPES: Record<string, string> = {
  m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', webm: 'audio/webm', ogg: 'audio/ogg',
  mp3: 'audio/mp3', wav: 'audio/wav', flac: 'audio/flac', '3gp': 'audio/3gpp',
};

/**
 * Gemini hears the audio itself (not just text), so it can tell voices apart, see who is talking to whom,
 * and separate side conversations from the main one. Throws on failure; callers fall back to Whisper.
 */
/** The owner's short voice sample, so their lines can be labelled "Me". */
export type VoiceSample = { mimeType: string; data: string };

export async function voiceSample(audio: Blob, filename: string): Promise<VoiceSample> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return { mimeType: AUDIO_TYPES[ext] ?? (audio.type || 'audio/mp4'), data: encodeBase64(new Uint8Array(await audio.arrayBuffer())) };
}

export const OWNER_HINT = `There are two audio clips, each introduced by a label. "VOICE SAMPLE" is only the phone owner reading
a fixed sentence so you know their voice: never transcribe it. "RECORDING" is what to transcribe, even if it is short.
Work in two steps. First label the voices in the RECORDING by sound alone, as usual ("Speaker 1", "Speaker 2", a
name...), keeping each voice's label the same on every line whatever is being said. Then compare each label's voice
with the VOICE SAMPLE (pitch, timbre, accent, pace) and set owner_voice to the label that is the same person, or ""
if none is. owner_match says how sure you are: "certain" (same voice, no doubt), "likely", "unsure", or "none" (the
owner is not speaking: often true when strangers talk nearby). A different person of the same gender is NOT the
owner. Never decide who is the owner from what they say.`;

export async function listen(audio: Blob, filename: string, vocab: string[] = [], owner: VoiceSample | null = null): Promise<Heard> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const mimeType = AUDIO_TYPES[ext] ?? (audio.type || 'audio/mp4');
  const data = encodeBase64(new Uint8Array(await audio.arrayBuffer()));
  const { res, model } = await geminiCall(
    ':generateContent',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...geminiAuth() },
      body: JSON.stringify({
        contents: [{ parts: [
          ...(owner ? [{ text: 'VOICE SAMPLE (do not transcribe):' }, { inlineData: owner }, { text: 'RECORDING:' }] : []),
          { inlineData: { mimeType, data } },
          { text: `${owner ? `${OWNER_HINT}\n\n` : ''}${LISTEN_PROMPT}
${vocabHint(vocab)}` },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: owner ? LISTEN_SCHEMA_OWNER : LISTEN_SCHEMA },
      }),
    },
    60_000,
  );
  const body = await res.json();
  logUsage('listen', body.usageMetadata, undefined, model);
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Gemini listen returned no text');
  const raw = JSON.parse(text);
  const heard = cleanHeard(raw);
  if (!owner) return heard;
  // Only a sure match becomes "Me"; otherwise promises stay "someone said" rather than being pinned on the owner.
  const sure = raw.owner_match === 'certain';
  console.log('owner voice', JSON.stringify({ voice: raw.owner_voice, match: raw.owner_match }));
  return asOwner(heard, sure && typeof raw.owner_voice === 'string' ? raw.owner_voice : '');
}

export function cleanHeard(raw: Partial<Heard>): Heard {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const scene = raw.scene ?? ({} as Scene);
  const utterances = (Array.isArray(raw.utterances) ? raw.utterances : [])
    .map((u) => ({
      at: str(u?.at),
      speaker: str(u?.speaker) || 'Someone',
      to: str(u?.to) || 'unknown',
      thread: Number.isInteger(u?.thread) && u.thread >= 0 ? u.thread : 0,
      text: str(u?.text),
    }))
    .filter((u) => u.text && !hasNonLatinScript(u.text));
  const used = new Set(utterances.map((u) => u.thread));
  const titles = new Map((Array.isArray(raw.threads) ? raw.threads : []).map((t) => [t?.id, str(t?.title)]));
  // The thread with the most lines is the main one, whatever number the model gave it.
  const counts = [...used].map((id) => [id, utterances.filter((u) => u.thread === id).length] as const);
  const mainId = counts.sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const threads = [...used].sort((a, b) => a - b).map((id) => ({
    id, title: titles.get(id) || (id === mainId ? 'Main' : 'Side talk'), main: id === mainId,
  }));
  return {
    scene: { kind: SCENES.includes(str(scene.kind)) ? str(scene.kind) : 'other', place: str(scene.place), note: str(scene.note) },
    threads,
    utterances,
  };
}

/**
 * Rename the voice that matched the sample to "Me", everywhere (speaker and who lines are said to). Picking the
 * owner after the voices are labelled keeps one voice from being split into "Me" and "Speaker 1" by content.
 */
export function asOwner(heard: Heard, ownerVoice: string): Heard {
  const label = ownerVoice.trim();
  if (/^me$/i.test(label)) return heard; // the model already called that voice "Me"
  // No sure match (or a label that isn't in the recording): nobody is "Me", even if the model wrote it.
  const valid = label && !/^media/i.test(label) && heard.utterances.some((u) => u.speaker === label);
  const swap = (x: string) => (valid && x === label ? 'Me' : /^me$/i.test(x) ? 'Someone' : x);
  return { ...heard, utterances: heard.utterances.map((u) => ({ ...u, speaker: swap(u.speaker), to: swap(u.to) })) };
}

/** "Teacher → everyone: ..." lines: readable for people, search and the extraction model. */
export function scriptOf(utterances: Utterance[]): string {
  return utterances.map((u) => `${u.speaker}${u.to && u.to !== 'unknown' ? ` → ${u.to}` : ''}: ${u.text}`).join('\n');
}
