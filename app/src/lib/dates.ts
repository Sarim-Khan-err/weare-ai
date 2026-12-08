/** Local calendar-day key, e.g. "2026-12-01". Days follow the phone's timezone, not UTC. */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "Today", "Yesterday", or a short date like "Mon, 30 Nov". `now` is injectable for tests. */
export function dayLabel(d: Date, now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return 'Today';
  if (dayKey(d) === dayKey(yesterday)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * When a task is due, for the Upcoming list: "Overdue · Tue 8 Dec", "Today · 5:00 PM", "Tomorrow · 10:00 AM",
 * or "Fri 11 Dec · 9:00 AM". `now` is injectable for tests.
 */
export function dueLabel(due: Date, now = new Date()): { text: string; overdue: boolean } {
  const time = due.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (due.getTime() < now.getTime()) {
    const when = dayKey(due) === dayKey(now) ? time : due.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return { text: `Overdue · ${when}`, overdue: true };
  }
  if (dayKey(due) === dayKey(now)) return { text: `Today · ${time}`, overdue: false };
  if (dayKey(due) === dayKey(tomorrow)) return { text: `Tomorrow · ${time}`, overdue: false };
  return { text: `${due.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`, overdue: false };
}
