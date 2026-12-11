import type { Memory } from '@/lib/timeline';

export type LooseEnds = {
  /** What the owner promised or was asked to do, still open. */
  mine: Memory[];
  /** What others promised the owner, still open. */
  theirs: Memory[];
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
    mine: open.filter((m) => m.owed !== 'them').filter(once),
    theirs: open.filter((m) => m.owed === 'them').filter(once),
    decided: memories.filter((m) => m.kind === 'decision').filter(once),
  };
}

export function isEmpty(l: LooseEnds) {
  return !l.mine.length && !l.theirs.length && !l.decided.length;
}
