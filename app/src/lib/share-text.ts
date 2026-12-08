/**
 * A moment as plain text, for the share sheet ("send Ali the notes" via WhatsApp, email...).
 * Pure, so it is unit-tested.
 */
export type ShareMoment = {
  started_at: string;
  summary: string | null;
  memories: { kind: string; title: string; details: string | null; due_at: string | null; done: boolean }[];
};

const fmtDue = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function momentText(m: ShareMoment): string {
  const when = new Date(m.started_at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const of = (...kinds: string[]) => m.memories.filter((x) => kinds.includes(x.kind));
  const lines = [`Notes · ${when}`];
  if (m.summary?.trim()) lines.push('', m.summary.trim());
  const todo = of('task', 'event');
  if (todo.length) {
    lines.push('', 'To do:');
    for (const t of todo) lines.push(`${t.done ? '✓' : '•'} ${t.title}${t.due_at ? ` (by ${fmtDue(t.due_at)})` : ''}`);
  }
  const ideas = of('idea');
  if (ideas.length) {
    lines.push('', 'Ideas:');
    for (const i of ideas) lines.push(`• ${i.title}`);
  }
  const people = [...new Set(of('person').map((p) => p.title))];
  if (people.length) lines.push('', `With: ${people.join(', ')}`);
  return lines.join('\n');
}
