// Shared AI + HTTP helpers for Weare AI edge functions.
//
// Secrets: GROQ_API_KEY, GEMINI_API_KEY.
// Optional overrides (no redeploy needed): WHISPER_MODEL, GEMINI_MODEL, EMBED_MODEL, GROQ_LLM_MODEL.

const WHISPER_MODEL = Deno.env.get('WHISPER_MODEL') ?? 'whisper-large-v3';
// Google retires model names for new keys; override with the GEMINI_MODEL secret.
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.8-flash';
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

/**
 * fetch with retries for temporary provider errors (rate limits, overloads).
 * Free tiers return 429/503 at busy times; waiting a few seconds usually succeeds.
 */
export async function fetchRetry(url: string, init: RequestInit, attempts = 4): Promise<Response> {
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

const groqAuth = () => ({ Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}` });
const geminiAuth = () => ({ 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! });

/**
 * Whisper via Groq, returning Latin script only: English, with any Urdu as Roman Urdu.
 * Language is left on auto-detect (forcing 'en' would translate Urdu away), but a Latin-script
 * prompt steers Whisper, and anything still in Urdu script is transliterated afterwards.
 */
export async function transcribe(audio: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', WHISPER_MODEL);
  form.append('response_format', 'json');
  // Style hint: Whisper continues in the script and register of its prompt.
  form.append('prompt', 'Okay, so kal meeting hai with Ali. Haan, I will send the deck tomorrow, theek hai?');
  const res = await fetchRetry(`${GROQ}/audio/transcriptions`, { method: 'POST', headers: groqAuth(), body: form });
  if (!res.ok) throw new Error(`Whisper ${res.status}: ${await res.text()}`);
  const text: string = ((await res.json()).text ?? '').trim();
  return hasNonLatinScript(text) ? await toLatinScript(text) : text;
}

/** Arabic/Urdu script, including Urdu-specific letters. */
const NON_LATIN = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const hasNonLatinScript = (s: string) => NON_LATIN.test(s);

async function toLatinScript(text: string): Promise<string> {
  try {
    const out = await generate({
      temperature: 0,
      system:
        'You rewrite speech transcripts into Latin script. If the speaker was speaking English, output it as English. ' +
        'Words that are genuinely Urdu become Roman Urdu (e.g. "kya haal hai", "theek hai"). Keep the meaning and wording; ' +
        'do not translate Urdu into English, do not summarise, do not add anything. Output only the rewritten transcript.',
      prompt: text,
    });
    const clean = out.trim();
    return clean && !hasNonLatinScript(clean) ? clean : text;
  } catch (e) {
    console.warn('latin rewrite failed:', e instanceof Error ? e.message : e);
    return text; // better an Urdu-script transcript than none
  }
}

/** 768-dim embeddings (matches vector(768) in the schema). */
export async function embed(texts: string[]): Promise<number[][]> {
  const res = await fetchRetry(`${GEMINI}/${EMBED_MODEL}:batchEmbedContents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...geminiAuth() },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text }] },
        outputDimensionality: 768,
      })),
    }),
  });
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
 * Generate text (or JSON when `schema` is set). Gemini first with 2 quick tries;
 * free Gemini is often overloaded, so fall back to a Groq chat model.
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
    res = await fetchRetry(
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
      2,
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
  const res = await fetchRetry(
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
    2,
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const text = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Gemini returned no text');
  return text;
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
