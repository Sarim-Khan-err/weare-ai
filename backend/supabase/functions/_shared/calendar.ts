/**
 * A small calendar for the extraction prompt. Models are unreliable at turning "by Friday" into a
 * date from a bare UTC timestamp, so we hand them the owner's local date and the next two weeks,
 * already worked out, in the phone's own time zone.
 */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "+05:00" for 300 minutes east of UTC. */
export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const m = Math.abs(minutes);
  return `${sign}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Wall-clock parts of an instant in a fixed UTC offset (read with getUTC*). */
function local(instant: Date, offsetMin: number) {
  return new Date(instant.getTime() + offsetMin * 60_000);
}

export function calendarContext(startedAtIso: string, offsetMin: number): string {
  const now = local(new Date(startedAtIso), offsetMin);
  const tz = offsetLabel(offsetMin);
  const h = now.getUTCHours();
  const time = `${h % 12 || 12}:${String(now.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  const date = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const lines: string[] = [];
  for (let i = 1; i <= 14; i++) {
    const d = new Date(now.getTime() + i * 86_400_000);
    const label = i === 1 ? ' (tomorrow)' : i <= 6 ? ' (this coming one)' : ' (next week)';
    lines.push(`  ${DAYS[d.getUTCDay()]} ${date(d)}${label}`);
  }
  return `It is now ${DAYS[now.getUTCDay()]} ${now.getUTCDate()} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}, ${time} local time (UTC${tz}). Today is ${date(now)}.
The coming days, already worked out (use these dates, never compute weekdays yourself):
${lines.join('\n')}
"By Friday", "on Friday", "before Thursday" all mean the date of the first such day listed above.
Write due_at in local time with the offset, e.g. ${date(now)}T17:00:00${tz}. If no time of day was said, use 09:00.`;
}

const DAY_WORDS: [number, RegExp][] = [
  [0, /\b(sunday|itwar|itwaar|itvaar)\b/],
  [1, /\b(monday|peer|pir)\b/],
  [2, /\b(tuesday|mangal)\b/],
  [3, /\b(wednesday|budh|budhwar)\b/],
  [4, /\b(thursday|jumerat|jumeraat)\b/],
  [5, /\b(friday|jumma|juma|jummah)\b/],
  [6, /\b(saturday|sanichar)\b/], // not "hafta": it also means "week"
];

/**
 * Models sometimes put "by Friday" on the wrong day even with the calendar in the prompt. If an
 * item names exactly one weekday and its due_at falls on a different one, move it to the next such
 * day (1-7 days ahead, as in the calendar), keeping the time of day. Anything else is left alone.
 */
export function fixWeekday(title: string, details: string, dueAt: string | null, startedAtIso: string, offsetMin: number): string | null {
  if (!dueAt) return dueAt;
  const ms = Date.parse(dueAt);
  if (isNaN(ms)) return dueAt;
  const text = `${title} ${details}`.toLowerCase();
  const said = [...new Set(DAY_WORDS.filter(([, re]) => re.test(text)).map(([d]) => d))];
  if (said.length !== 1) return dueAt;
  const due = local(new Date(ms), offsetMin);
  if (due.getUTCDay() === said[0]) return dueAt;
  const now = local(new Date(startedAtIso), offsetMin);
  const ahead = ((said[0] - now.getUTCDay() + 6) % 7) + 1;
  const day = new Date(now.getTime() + ahead * 86_400_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${day.getUTCFullYear()}-${p(day.getUTCMonth() + 1)}-${p(day.getUTCDate())}T${p(due.getUTCHours())}:${p(due.getUTCMinutes())}:${p(due.getUTCSeconds())}${offsetLabel(offsetMin)}`;
}
