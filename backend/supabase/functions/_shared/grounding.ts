/**
 * Guards against made-up memories. The extraction model returns, with every item, the words it came
 * from ("said"). An item is kept only if those words are really in the transcript, so a task nobody
 * mentioned can't appear on Today. People must be named in the transcript too, and due dates can't be
 * in the past. Pure functions, unit-tested.
 */
const words = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);

/** One edit apart counts as the same word (speech-to-text spells Roman Urdu loosely: "bhejna"/"bejna"). */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Share of the quote's words that appear in the transcript (0..1). An empty quote scores 0. */
export function groundedShare(said: string, transcript: string): number {
  const q = words(said);
  if (!q.length) return 0;
  const t = words(transcript);
  const tset = new Set(t);
  const hit = q.filter((w) => tset.has(w) || t.some((x) => near(w, x))).length;
  return hit / q.length;
}

// People named by role, not name: nothing to look for in the transcript.
const ROLE = /^(teacher|sir|madam|miss|professor|prof|boss|manager|client|doctor|dr|mom|dad|ammi|abbu|bhai|baji)\b/i;

export type Item = { kind: string; title: string; details?: string; due_at?: string | null; said?: string };

/**
 * Keep only items backed by the transcript.
 * - task / event / idea: at least half the words of `said` must be in the transcript. A missing quote
 *   keeps the item (older model replies), so this can only remove what it can check.
 * - person: the name (or a near spelling) must be in the transcript, unless it's a role like "Teacher".
 * - due_at more than a day before the recording started is dropped (a date can't be due in the past).
 */
export function keepGrounded<T extends Item>(items: T[], transcript: string, startedAtIso: string): T[] {
  const start = Date.parse(startedAtIso);
  return items
    .filter((i) => {
      if (i.kind === 'person') {
        if (ROLE.test(i.title.trim())) return true;
        return groundedShare(i.title, transcript) >= 0.5;
      }
      if (i.kind === 'topic') return true;
      if (!i.said || !i.said.trim()) return true;
      return groundedShare(i.said, transcript) >= 0.5;
    })
    .map((i) => {
      if (i.due_at && Number.isFinite(start) && Date.parse(i.due_at) < start - 86_400_000) return { ...i, due_at: null };
      return i;
    });
}
