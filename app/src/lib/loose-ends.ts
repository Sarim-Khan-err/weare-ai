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
  const seen = new Set<string>();
  return tasks.filter((t) => {
    const k = `${t.title.trim().toLowerCase()}|${t.due_at.slice(0, 10)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
