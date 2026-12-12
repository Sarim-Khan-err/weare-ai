// Pre-meeting briefs: for each meeting coming up, what Dot remembers about the people in it.
// Built without an AI call, from tasks and moment summaries that mention them.

export type Meeting = { id: string; title: string; at: string; people: string[] };
export type Mem = { title: string; details: string | null; owed: string | null; who: string | null; done: boolean };
export type Moment = { started_at: string; summary: string | null };
export type Brief = { id: string; title: string; at: string; body: string };

const STOP = new Set(['meeting', 'call', 'sync', 'with', 'and', 'the', 'for', 'about', 'catch', 'up', 'lunch', 'dinner',
  'coffee', 'chat', 'weekly', 'daily', 'team', 'standup', 'review', 'intro', 'demo', 'me', 'my', 'zoom', 'meet', 'google']);

/** People in a meeting: guest names (or the name part of an email) and capitalised names in the title. */
export function meetingPeople(title: string, guests: { name?: string | null; email?: string | null }[], ownEmail = ''): string[] {
  const out: string[] = [];
  const add = (n: string) => {
    const name = n.trim();
    if (name.length >= 2 && !STOP.has(name.toLowerCase()) && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  };
  for (const g of guests) {
    if (g.email && ownEmail && g.email.toLowerCase() === ownEmail.toLowerCase()) continue;
    const first = (g.name ?? '').trim().split(/\s+/)[0] || (g.email ?? '').split('@')[0].split(/[._-]/)[0];
    if (first && !/^(no-?reply|calendar|team|info)$/i.test(first)) add(first[0].toUpperCase() + first.slice(1));
  }
  for (const w of title.match(/\b[A-Z][a-z]{2,}\b/g) ?? []) add(w);
  return out.slice(0, 4);
}

const mentions = (text: string | null | undefined, name: string) =>
  !!text && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** One notification body: what you owe them, what they owe you, and the last time you talked. Null if Dot knows nothing. */
export function briefFor(m: Meeting, mems: Mem[], moments: Moment[]): Brief | null {
  if (!m.people.length) return null;
  const about = (x: Mem) => m.people.some((p) => mentions(x.who, p) || mentions(x.title, p) || mentions(x.details, p));
  const open = mems.filter((x) => !x.done && about(x));
  const mine = open.filter((x) => x.owed !== 'them').map((x) => x.title);
  const theirs = open.filter((x) => x.owed === 'them').map((x) => x.title);
  const last = moments
    .filter((x) => m.people.some((p) => mentions(x.summary, p)))
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const parts: string[] = [];
  if (mine.length) parts.push(`You owe: ${mine.slice(0, 2).join('; ')}${mine.length > 2 ? ` +${mine.length - 2}` : ''}.`);
  if (theirs.length) parts.push(`They owe: ${theirs.slice(0, 2).join('; ')}.`);
  if (last?.summary) parts.push(`Last time: ${clip(last.summary, 110)}`);
  if (!parts.length) return null;
  return { id: m.id, title: `Before ${clip(m.title, 40)}`, at: m.at, body: parts.join(' ') };
}
