/** Which task reminders should be on the phone, and how to get there from what is scheduled now. Pure. */
export type ReminderTask = { id: string; title: string; due_at: string | null; done: boolean };
export type Reminder = { id: string; taskId: string; at: number; title: string; body: string };

const PREFIX = 'task-';
const HORIZON_MS = 30 * 86_400_000; // a month ahead; nearer ones are rescheduled on every open
const MAX = 50; // Android caps alarms per app; stay well under

export const reminderId = (taskId: string) => `${PREFIX}${taskId}`;

export function planReminders(tasks: ReminderTask[], now: Date): Reminder[] {
  const t0 = now.getTime();
  return tasks
    .filter((t) => !t.done && t.due_at)
    .map((t) => ({ t, at: Date.parse(t.due_at!) }))
    .filter(({ at }) => Number.isFinite(at) && at > t0 && at - t0 <= HORIZON_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX)
    .map(({ t, at }) => ({ id: reminderId(t.id), taskId: t.id, at, title: t.title, body: 'Reminder from Dot' }));
}

/** Only touches reminders this module made (ids starting "task-"). */
export function diffReminders(want: Reminder[], have: { id: string; at: number }[]) {
  const mine = have.filter((h) => h.id.startsWith(PREFIX));
  const wantById = new Map(want.map((w) => [w.id, w]));
  const haveById = new Map(mine.map((h) => [h.id, h]));
  const cancel = mine.filter((h) => wantById.get(h.id)?.at !== h.at).map((h) => h.id);
  const add = want.filter((w) => haveById.get(w.id)?.at !== w.at);
  return { cancel, add };
}

export type BriefTask = { title: string; due_at: string | null; owed?: string | null; who?: string | null };
export const BRIEF_ID = 'brief';
const BRIEF_HOUR = 8;

/** The next 8:00 local morning after `now`. */
export function nextMorning(now: Date): Date {
  const t = new Date(now);
  t.setHours(BRIEF_HOUR, 0, 0, 0);
  if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
  return t;
}

/**
 * The morning brief: what's due that day, what's late, and promises waiting on others. Written when
 * the app syncs (the phone has no server push), so it is as fresh as the last time Dot was opened.
 * Null when there is nothing worth waking someone for.
 */
export function planBrief(tasks: BriefTask[], now: Date): { at: number; title: string; body: string } | null {
  const morning = nextMorning(now);
  const end = new Date(morning);
  end.setHours(23, 59, 59, 999);
  const due = tasks.filter((t) => t.due_at && Date.parse(t.due_at) >= morning.getTime() && Date.parse(t.due_at) <= end.getTime());
  const late = tasks.filter((t) => t.due_at && Date.parse(t.due_at) < morning.getTime());
  const waiting = tasks.filter((t) => t.owed === 'them');
  if (!due.length && !late.length && !waiting.length) return null;
  const list = (xs: BriefTask[]) => xs.slice(0, 3).map((t) => t.title).join(', ') + (xs.length > 3 ? ` +${xs.length - 3}` : '');
  const parts = [
    due.length ? `Today: ${list(due)}` : '',
    late.length ? `${late.length} overdue` : '',
    waiting.length ? `Waiting on ${[...new Set(waiting.map((t) => t.who).filter(Boolean))].slice(0, 2).join(' and ') || 'others'}: ${list(waiting)}` : '',
  ].filter(Boolean);
  const title = due.length ? `${due.length} thing${due.length > 1 ? 's' : ''} for today` : late.length ? 'Loose ends from earlier' : 'Waiting on others';
  return { at: morning.getTime(), title, body: parts.join(' · ') };
}
