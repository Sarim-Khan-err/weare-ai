// Dot's laptop helper: carries out the "Hey Dot, …" requests the owner approved on their phone for
// their computer ("update the pricing on my site", "find the cheapest flight to Dubai next week").
//
//   npm run helper            # keep running; checks every 20 seconds
//   npm run helper -- --once  # do what is waiting, then stop
//
// Each request goes to Claude Code (headless, `claude -p`) working in one folder (DOT_WORKDIR, default
// ~/Dot), with file and web tools only: no shell commands unless DOT_HELPER_TOOLS widens them. The
// result shows on the phone. Only requests the owner approved are ever touched.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { supabase } from './supabase.ts';

const WORKDIR = process.env.DOT_WORKDIR ?? join(homedir(), 'Dot');
const TOOLS = process.env.DOT_HELPER_TOOLS ?? 'Read,Glob,Grep,Edit,Write,WebSearch,WebFetch,mcp__weare';
const EVERY_MS = 20_000;
const LIMIT_MS = 20 * 60_000;
const WORKING = 'Working on it on your laptop…';

type Row = { id: string; kind: string; title: string; said: string; draft: Record<string, unknown> };

/** Take the next approved laptop request, marking it so a second helper (or a retry) leaves it alone. */
async function claimNext(): Promise<Row | null> {
  const { data } = await supabase.from('actions').select('id, kind, title, said, draft')
    .eq('status', 'approved').in('kind', ['computer', 'other']).is('result', null).order('created_at').limit(1);
  const row = (data ?? [])[0] as Row | undefined;
  if (!row) return null;
  const { data: claimed } = await supabase.from('actions').update({ result: WORKING })
    .eq('id', row.id).eq('status', 'approved').is('result', null).select('id');
  return claimed?.length ? row : null;
}

export function promptFor(a: Row): string {
  const steps = Array.isArray(a.draft?.steps) ? (a.draft.steps as string[]) : [];
  return [
    'The user asked their assistant Dot, out loud, to do this on their computer, and approved it on their phone:',
    `"${a.said}"`,
    `Summary: ${a.title}`,
    steps.length ? `Suggested steps: ${steps.join(' → ')}` : '',
    '',
    `Work only inside ${WORKDIR} and on the web. Do not send messages, buy, pay, sign up or delete anything;`,
    'if the request needs one of those, stop and say what the user should do.',
    'Finish with 1-3 plain sentences for their phone: what you did, where the result is, or why you could not.',
  ].filter(Boolean).join('\n');
}

function runClaude(prompt: string): Promise<{ ok: boolean; text: string }> {
  return new Promise((resolve) => {
    // The prompt goes in on stdin, so nothing the user said is ever parsed by a shell.
    // Fixed arguments only (TOOLS is the owner's own setting), so one command line is safe for the shell
    // Windows needs to find claude.cmd / claude.exe.
    const cmd = `claude -p --output-format json --permission-mode acceptEdits --allowedTools "${TOOLS.replace(/"/g, '')}"`;
    const child = spawn(cmd, { cwd: WORKDIR, shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => child.kill(), LIMIT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => resolve({ ok: false, text: `Could not start Claude Code: ${e.message}` }));
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        const text = String(j.result ?? '').trim() || 'Finished.';
        resolve({ ok: !j.is_error && code === 0, text: friendly(text) });
      } catch {
        resolve({ ok: false, text: (err || out || `Claude Code stopped (exit ${code}).`).trim().slice(-500) });
      }
    });
    child.stdin.end(prompt);
  });
}

/** Errors the owner can act on, said plainly for the phone. */
export function friendly(text: string): string {
  if (/authenticat|log ?in|oauth/i.test(text) && text.length < 300) {
    return 'Claude Code on your laptop is signed out. Open a terminal, run claude, type /login, then approve this again.';
  }
  if (/usage limit|rate limit/i.test(text) && text.length < 300) return 'Claude Code hit its usage limit. Approve this again later.';
  return text;
}

async function report(id: string, ok: boolean, text: string) {
  await supabase.from('actions').update({
    status: ok ? 'done' : 'dismissed', result: text.slice(0, 2000), decided_at: new Date().toISOString(),
  }).eq('id', id);
}

async function tick(): Promise<boolean> {
  const a = await claimNext();
  if (!a) return false;
  console.error(`→ ${a.title}`);
  const r = await runClaude(promptFor(a));
  await report(a.id, r.ok, r.text);
  console.error(`${r.ok ? '✓' : '✗'} ${r.text.split('\n')[0].slice(0, 160)}`);
  return true;
}

export async function helper(once = false) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not signed in. Run: npm run login');
  mkdirSync(WORKDIR, { recursive: true });
  console.error(`Dot helper for ${data.user.email}. Working folder: ${WORKDIR}. Tools: ${TOOLS}`);
  do {
    try {
      while (await tick()) { /* drain the queue */ }
    } catch (e) {
      console.error('helper:', e instanceof Error ? e.message : e);
    }
    if (!once) await new Promise((r) => setTimeout(r, EVERY_MS));
  } while (!once);
}
