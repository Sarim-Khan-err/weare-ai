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
export function dedupeUpcoming<T extends { title: string; due_at: string }>(tasks: T[]): T[] {
  const kept: T[] = [];
  for (const t of tasks) {
    if (!kept.some((k) => sameTask(k, t))) kept.push(t);
  }
  return kept;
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
  return 1 - editDistance(x, y) / Math.max(x.length, y.length) >= 0.78;
}
