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
    .map(({ t, at }) => ({ id: reminderId(t.id), taskId: t.id, at, title: t.title, body: 'Reminder from Ezo' }));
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
