import type { Memory } from '@/lib/timeline';

export type LooseEnds = {
  /** What the owner promised or was asked to do, still open. */
  mine: Memory[];
  /** What others promised the owner, still open. */
  theirs: Memory[];
  /** Promises heard when Dot couldn't tell whose voice was the owner's (no voice sample). */
  unsure: Memory[];
  decided: Memory[];
};

/**
 * The day's loose ends from its memories: open promises both ways, and decisions.
 * Tasks with no `owed` (older moments) count as the owner's.
 */
export function looseEnds(memories: Memory[]): LooseEnds {
  const seen = new Set<string>();
  const once = (m: Memory) => {
    const k = `${m.kind}:${m.title.trim().toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  const open = memories.filter((m) => m.kind === 'task' && !m.done);
  return {
    mine: open.filter((m) => m.owed !== 'them' && m.owed !== 'unknown').filter(once),
    theirs: open.filter((m) => m.owed === 'them').filter(once),
    unsure: open.filter((m) => m.owed === 'unknown').filter(once),
    decided: memories.filter((m) => m.kind === 'decision').filter(once),
  };
}

export function isEmpty(l: LooseEnds) {
  return !l.mine.length && !l.theirs.length && !l.unsure.length && !l.decided.length;
}

/** "Call landlord" + who "landlord" reads twice; show who only when the title doesn't already say it. */
export function withWho(title: string, who?: string | null): string {
  if (!who || title.toLowerCase().includes(who.toLowerCase())) return title;
  return `${title} (${who})`;
}

/** Same task said twice (or re-captured) shows once: same title, same due day. */
export function dedupeUpcoming<T extends { title: string; due_at: string; id?: string }>(tasks: T[]): (T & { twins: string[] })[] {
  const kept: (T & { twins: string[] })[] = [];
  for (const t of tasks) {
    const first = kept.find((k) => sameTask(k, t));
    if (!first) kept.push({ ...t, twins: [] });
    else if (t.id) first.twins.push(t.id); // ticking the one shown ticks its repeats too
  }
  return kept;
}

const STOP = new Set(['to', 'the', 'a', 'an', 'for', 'of', 'and', 'my', 'about', 'on', 'with']);
const words = (t: string) => new Set(norm(t).split(' ').filter((w) => w && !STOP.has(w)));

/** Share of words in common, ignoring order and small words ("send Ahmed pitch deck" ~ "send pitch deck to Ahmed"). */
function wordOverlap(a: string, b: string): number {
  const x = words(a), y = words(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.max(1, Math.max(x.size, y.size));
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The same task heard twice or slightly wrong ("Call Bilal" / "Call Pilal"): same first word, nearly the
 * same letters, due within 3 days. Matches the server's check (backend/.../_shared/dedupe.ts).
 */
export function sameTask(a: { title: string; due_at: string }, b: { title: string; due_at: string }): boolean {
  if (Math.abs(Date.parse(a.due_at) - Date.parse(b.due_at)) > 3 * 86_400_000) return false;
  const x = norm(a.title), y = norm(b.title);
  if (!x || !y || x.split(' ')[0] !== y.split(' ')[0]) return false;
  return 1 - editDistance(x, y) / Math.max(x.length, y.length) >= 0.78 || wordOverlap(x, y) >= 0.75;
}

/**
 * A promise Dot can turn into a draft ("Send Ali the contract" -> "Draft an email: send Ali the contract"),
 * or null for things only you can do ("Buy groceries").
 */
export function draftPrompt(title: string): string | null {
  const t = title.trim();
  if (!/^(send|email|e-mail|mail|share|forward|follow up|reply|message|text|tell|ask|remind|invite|introduce|update|thank)\b/i.test(t)) return null;
  if (!/\b[A-Z][a-z]+\b/.test(t.replace(/^\S+\s*/, '')) && !/\b(team|group|founders|investors|client|everyone)\b/i.test(t)) return null;
  return `Draft an email: ${t[0].toLowerCase()}${t.slice(1)}`;
}
