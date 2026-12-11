import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { vocabHint, whisperNames } from "./vocab.ts";

// Shared AI + HTTP helpers for Dot AI edge functions.
//
// Secrets: GROQ_API_KEY, GEMINI_API_KEY.
// Optional overrides (no redeploy needed): WHISPER_MODEL, GEMINI_MODEL, EMBED_MODEL, GROQ_LLM_MODEL.

const WHISPER_MODEL = Deno.env.get('WHISPER_MODEL') ?? 'whisper-large-v3';
// Google retires model names for new keys; override with the GEMINI_MODEL secret.
// 2026-12-11: gemini-3.8-flash hung (no reply in 20 s) on this key; 3.6-flash answers in ~2 s.
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.6-flash';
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

// ---- Gemini "busy" memory (a simple circuit breaker).
// Free Gemini is often overloaded for minutes at a time. After one busy answer we skip it
// for a while and go straight to Groq, instead of making every request wait for retries.
// State lives per function instance, which is enough: warm instances serve most requests.
const GEMINI_COOLDOWN_MS = 5 * 60 * 1000;
let geminiBusyUntil = 0;

const geminiReady = () => Date.now() >= geminiBusyUntil;

function noteGeminiFailure(reason: string) {
  geminiBusyUntil = Date.now() + GEMINI_COOLDOWN_MS;
  console.warn(`gemini busy (${reason}); using groq for ${GEMINI_COOLDOWN_MS / 60000} min`);
}

/** One quick Gemini call: no retries, short time limit, and trips the busy memory on failure. */
async function geminiFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  if (!geminiReady()) throw new Error('Gemini recently busy; skipped');
  try {
    const res = await fetchRetry(url, init, 1, timeoutMs);
    if (TEMPORARY.includes(res.status)) noteGeminiFailure(`HTTP ${res.status}`);
    return res;
  } catch (e) {
    noteGeminiFailure(e instanceof Error ? e.message : 'network error');
    throw e;
  }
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
  const res = fast ? await geminiFetch(url, init, 3000) : await fetchRetry(url, init, 4, 15000);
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

/**
 * Generate text (or JSON when `schema` is set). One quick Gemini try (skipped while it is
 * known to be busy), then a Groq chat model.
 */
export async function generate(opts: GenerateOptions): Promise<string> {
  try {
    return await generateGemini(opts);
  } catch (e) {
    console.warn('gemini failed, falling back to groq:', e instanceof Error ? e.message : e);
    return await generateGroq(opts);
  }
}

/**
 * Stream generated text as chunks. Gemini first; if it fails before sending anything
 * (overload, quota), fall back to a Groq stream. A failure mid-stream is thrown.
 */
export async function* generateStream(opts: GenerateOptions): AsyncGenerator<string> {
  let res: Response;
  try {
    res = await geminiFetch(
      `${GEMINI}/${GEMINI_MODEL}:streamGenerateContent?alt=sse`,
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
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  } catch (e) {
    console.warn('gemini stream failed, falling back to groq:', e instanceof Error ? e.message : e);
    yield* groqStream(opts);
    return;
  }
  for await (const data of sseData(res)) {
    const text = JSON.parse(data).candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text === 'string' && text) yield text;
  }
}

async function* groqStream({ prompt, system, temperature = 0.2 }: GenerateOptions): AsyncGenerator<string> {
  const model = await pickGroqModel();
  const res = await fetchRetry(`${GROQ}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...groqAuth() },
    body: JSON.stringify({
      model,
      temperature,
      stream: true,
      messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${model} ${res.status}: ${await res.text()}`);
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
  const res = await geminiFetch(
    `${GEMINI}/${GEMINI_MODEL}:generateContent`,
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
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const body = await res.json();
  logUsage('generate', body.usageMetadata);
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
export function logUsage(step: string, u: any, seconds?: number) {
  if (!u) return;
  // deno-lint-ignore no-explicit-any
  const byMode = (mode: string) => (u.promptTokensDetails ?? []).find((d: any) => d.modality === mode)?.tokenCount ?? 0;
  console.log('usage', JSON.stringify({
    step, model: GEMINI_MODEL, audio: byMode('AUDIO'), text: byMode('TEXT') || (u.promptTokenCount ?? 0) - byMode('AUDIO'),
    out: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), ...(seconds ? { seconds } : {}),
  }));
}

/** Preferred Groq chat models, best first. Groq retires names, so we pick from what the key can see. */
const GROQ_PREFERRED = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
let groqModel: string | undefined; // cached for the life of the worker

async function pickGroqModel(): Promise<string> {
  if (groqModel) return groqModel;
  const override = Deno.env.get('GROQ_LLM_MODEL');
  if (override) return (groqModel = override);
  const res = await fetchRetry(`${GROQ}/models`, { headers: groqAuth() });
  if (!res.ok) throw new Error(`Groq models ${res.status}: ${await res.text()}`);
  const ids: string[] = ((await res.json()).data ?? []).map((m: { id: string }) => m.id);
  const chosen = GROQ_PREFERRED.find((id) => ids.includes(id)) ?? ids.find((id) => !/whisper|tts|guard|distil/i.test(id));
  if (!chosen) throw new Error('No Groq chat model available');
  return (groqModel = chosen);
}

async function generateGroq({ prompt, system, schema, temperature = 0.2 }: GenerateOptions): Promise<string> {
  const model = await pickGroqModel();
  const res = await fetchRetry(`${GROQ}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...groqAuth() },
    body: JSON.stringify({
      model,
      temperature,
      ...(schema ? { response_format: { type: 'json_object' } } : {}),
      messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${model} ${res.status}: ${await res.text()}`);
  console.log('generated with groq model', model);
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

export const OWNER_HINT = `The FIRST audio clip is only a sample of the phone owner's voice; do not transcribe it.
The SECOND clip is the recording. Label every line spoken in the owner's voice "Me". Only use "Me" when the voice
clearly matches the sample; other voices get the usual labels.`;

export async function listen(audio: Blob, filename: string, vocab: string[] = [], owner: VoiceSample | null = null): Promise<Heard> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const mimeType = AUDIO_TYPES[ext] ?? (audio.type || 'audio/mp4');
  const data = encodeBase64(new Uint8Array(await audio.arrayBuffer()));
  const res = await fetchRetry(
    `${GEMINI}/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...geminiAuth() },
      body: JSON.stringify({
        contents: [{ parts: [
          ...(owner ? [{ inlineData: owner }] : []),
          { inlineData: { mimeType, data } },
          { text: `${owner ? `${OWNER_HINT}\n\n` : ''}${LISTEN_PROMPT}
${vocabHint(vocab)}` },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: LISTEN_SCHEMA },
      }),
    },
    2,
    100_000,
  );
  if (!res.ok) throw new Error(`Gemini listen ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  logUsage('listen', body.usageMetadata);
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Gemini listen returned no text');
  return cleanHeard(JSON.parse(text));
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

/** "Teacher → everyone: ..." lines: readable for people, search and the extraction model. */
export function scriptOf(utterances: Utterance[]): string {
  return utterances.map((u) => `${u.speaker}${u.to && u.to !== 'unknown' ? ` → ${u.to}` : ''}: ${u.text}`).join('\n');
}
