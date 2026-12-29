/**
 * Dot web demo: paste a conversation, see the promises Dot finds and approve a drafted follow-up.
 * It runs the same understanding code as the phone app (backend/supabase/functions/_shared), so the demo
 * shows the real thing. Nothing typed here is stored, and nothing is ever sent.
 *
 * Env: GROQ_API_KEY and/or GEMINI_API_KEY. Optional: PORT (8088), DAILY_LIMIT (300 AI requests for everyone).
 */
import { draftActions, forgetIn, ownerAsks, understand } from '../backend/supabase/functions/_shared/pipeline.ts';
import type { Heard, Utterance } from '../backend/supabase/functions/_shared/ai.ts';

const MAX_CHARS = 3000;
const PER_MINUTE = 6;

/**
 * "Me: ..." / "Ali: ..." lines become separate speakers, as the app hears them. Text without names on every
 * line is treated like a plain transcript (null), where Dot must not guess who said what.
 */
export function parseTalk(text: string): Heard | null {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const parts = lines.map((l) => l.match(/^([\p{L}][\p{L} .'-]{0,29}):\s*(.+)$/u));
  if (!parts.length || parts.some((p) => !p)) return null;
  const said = parts.map((p) => ({ speaker: /^(me|i)$/i.test(p![1].trim()) ? 'Me' : p![1].trim(), text: p![2] }));
  const names = [...new Set(said.map((s) => s.speaker))];
  const utterances: Utterance[] = said.map((s) => ({
    ...s, at: '', thread: 0,
    to: names.length === 2 ? names.find((n) => n !== s.speaker)! : 'unknown',
  }));
  return { scene: { kind: 'meeting', place: '', note: '' }, threads: [{ id: 0, title: 'Conversation', main: true }], utterances };
}

const offset = (v: unknown) => (Number.isInteger(v) && Math.abs(v as number) <= 840 ? (v as number) : 300);

type Body = { text?: unknown; tz?: unknown; task?: { title?: unknown; who?: unknown; owed?: unknown } };

async function read(body: Body) {
  const text = body.text as string;
  const heard = parseTalk(text);
  const now = new Date().toISOString();
  if (forgetIn(heard, text)) return { forgotten: true };
  const tz = offset(body.tz);
  const found = await understand(text, now, heard, tz, 'demo');
  const asks = ownerAsks(heard, text);
  const people = found.items.filter((i) => i.kind === 'person').map((i) => ({ title: i.title, details: i.details ?? null }));
  // The promises are still worth showing if drafting fails.
  let drafts: Awaited<ReturnType<typeof draftActions>> = [];
  let draftFailed = false;
  if (asks.length) {
    try { drafts = await draftActions(people, asks, text, now, tz); } catch (e) { draftFailed = true; console.warn('draft failed', e instanceof Error ? e.message : e); }
  }
  return { summary: found.summary, items: found.items, drafts, draftFailed, speakers: heard !== null };
}

async function draft(body: Body) {
  const title = String(body.task?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const who = String(body.task?.who ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!title || !who) return null;
  const ask = body.task?.owed === 'them'
    ? `email ${who} a short, polite reminder about what they promised me: "${title}"`
    : `email ${who} a short follow-up on what I promised: "${title}". It is not done yet, so do not say it is done, sent or attached`;
  const [d] = await draftActions([], [ask], body.text as string, new Date().toISOString(), offset(body.tz));
  return d ? { ...d, kind: 'email', title: `Email ${who}` } : null;
}

const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', png: 'image/png' };
const FILES = new Set(['index.html', 'style.css', 'app.js', 'favicon.png']);
const SAFE = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...SAFE, 'Cache-Control': 'no-store' } });

/** The AI keys are paid for by the team, so a public page needs limits: per visitor per minute, and per day overall. */
export function makeHandler(dailyLimit = Number(Deno.env.get('DAILY_LIMIT')) || 300) {
  const recent = new Map<string, number[]>();
  let day = '', used = 0;
  const limited = (ip: string): string | null => {
    const now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; recent.clear(); }
    const mine = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (mine.length >= PER_MINUTE) return 'That was quick! Please wait a minute and try again.';
    if (used >= dailyLimit) return 'The demo has reached its limit for today. Please try again tomorrow.';
    recent.set(ip, [...mine, now]); used++;
    return null;
  };

  return async (req: Request, info: { remoteAddr: { hostname?: string } | Deno.Addr }): Promise<Response> => {
    const path = new URL(req.url).pathname;
    if (path === '/health') return reply({ ok: true });
    if (req.method === 'GET') {
      const name = path === '/' ? 'index.html' : path.slice(1);
      if (!FILES.has(name)) return new Response('Not found', { status: 404, headers: SAFE });
      const file = await Deno.readFile(new URL(`./public/${name}`, import.meta.url));
      return new Response(file, { headers: { ...SAFE, 'Content-Type': TYPES[name.split('.').pop()!], 'Cache-Control': 'no-cache' } });
    }
    if (req.method !== 'POST' || !['/api/read', '/api/draft'].includes(path)) return reply({ error: 'Not found' }, 404);
    if (Number(req.headers.get('content-length') ?? 0) > 20_000) return reply({ error: 'That is too long.' }, 413);

    let body: Body;
    try { body = await req.json(); } catch { return reply({ error: 'Could not read that request.' }, 400); }
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (text.split(/\s+/).length < 3) return reply({ error: 'Type a short conversation first.' }, 400);
    if (text.length > MAX_CHARS) return reply({ error: `Please keep it under ${MAX_CHARS} characters.` }, 413);
    const stop = limited(('hostname' in info.remoteAddr && info.remoteAddr.hostname) || 'unknown');
    if (stop) return reply({ error: stop }, 429);

    try {
      const out = path === '/api/read' ? await read({ ...body, text }) : await draft({ ...body, text });
      return out ? reply(out) : reply({ error: 'Could not write that draft. Please try again.' }, 502);
    } catch (e) {
      console.error(path, e instanceof Error ? e.message : e);
      return reply({ error: 'The AI model is busy. Please try again in a moment.' }, 503);
    }
  };
}

if (import.meta.main) {
  if (!Deno.env.get('GROQ_API_KEY') && !Deno.env.get('GEMINI_API_KEY')) console.warn('No GROQ_API_KEY or GEMINI_API_KEY set: the page opens, but reading a conversation will fail.');
  Deno.serve({ port: Number(Deno.env.get('PORT')) || 8088 }, makeHandler());
}
