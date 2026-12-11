// The same task said twice ("send Ahmed the deck" this morning, again this evening), or heard slightly
// wrong ("Call Bilal" / "Call Pilal"), must not show up as two loose ends.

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

/** 1 for the same text, falling as more letters differ. */
export function textSimilarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  return 1 - editDistance(x, y) / Math.max(x.length, y.length);
}

const STOP = new Set(['to', 'the', 'a', 'an', 'for', 'of', 'and', 'my', 'about', 'on', 'with']);

/** Share of words in common, ignoring order and small words. */
export function wordOverlap(a: string, b: string): number {
  const w = (t: string) => new Set(norm(t).split(' ').filter((x) => x && !STOP.has(x)));
  const x = w(a), y = w(b);
  return [...x].filter((v) => y.has(v)).length / Math.max(1, x.size, y.size);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export type TaskLike = { title: string; due_at?: string | null; embedding?: number[] | null };

const DAY = 86_400_000;

/** Due within 3 days of each other. If either has no date, a date was just added or dropped: still close. */
function closeDates(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return true;
  return Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * DAY;
}

/** Is `next` the same task as `prev`? Same first word (the verb) and nearly the same words, or same meaning. */
export function sameTask(next: TaskLike, prev: TaskLike): boolean {
  if (!closeDates(next.due_at, prev.due_at)) return false;
  const verb = (t: string) => norm(t).split(' ')[0];
  if (verb(next.title) === verb(prev.title) &&
    (textSimilarity(next.title, prev.title) >= 0.78 || wordOverlap(next.title, prev.title) >= 0.75)) return true;
  return !!(next.embedding && prev.embedding && cosine(next.embedding, prev.embedding) >= 0.93);
}

/** Parse a pgvector value as Supabase returns it ("[0.1,0.2,…]"). */
export function vector(v: unknown): number[] | null {
  if (Array.isArray(v)) return v as number[];
  if (typeof v !== 'string') return null;
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : null;
  } catch {
    return null;
  }
}
