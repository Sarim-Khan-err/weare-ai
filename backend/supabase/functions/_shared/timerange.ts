/**
 * Turn the time words in a question into a date range in the user's local time, so Ask searches the
 * right stretch of memory ("what did I decide about pricing last month?", "pichle hafte kya hua?").
 * English and Roman Urdu. Returns null when the question names no time (search everything).
 * Pure: `now` and the UTC offset are passed in, so it is unit-tested.
 */
export type Range = { from: Date; to: Date; label: string };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = new RegExp(`\\b(${MONTHS.join('|')}|${MONTHS.map((m) => m.slice(0, 3)).join('|')})\\b`);
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5 };

const DAY = 86_400_000;

export function timeRange(question: string, now: Date, offsetMin: number): Range | null {
  const q = ` ${question.toLowerCase().replace(/[?.!,]/g, ' ')} `;
  // Local midnight of "today", as a real instant.
  const local = new Date(now.getTime() + offsetMin * 60_000);
  const today = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offsetMin * 60_000);
  const days = (n: number) => new Date(today.getTime() + n * DAY);
  const r = (from: Date, to: Date, label: string): Range => ({ from, to, label });
  const has = (re: RegExp) => re.test(q);

  if (has(/\b(today|aaj|aj)\b/) && !has(/\baaj kal\b/)) return r(today, days(1), 'today');
  if (has(/\b(yesterday|guzra kal|kal raat)\b/) || has(/\bkal\b.*\b(kya|kia)\b.*\b(hua|tha|thi|kaha|kiya)\b/)) return r(days(-1), today, 'yesterday');
  if (has(/\b(day before yesterday|parson)\b/)) return r(days(-2), days(-1), 'the day before yesterday');

  const ago = q.match(/\b(\d+|one|two|three|four|five|six|seven|ek|do|teen|char|chaar|panch|paanch) (days?|din) (ago|pehle|pehley)\b/);
  if (ago) {
    const n = Number(ago[1]) || NUM[ago[1]];
    return r(days(-n), days(-n + 1), `${n} days ago`);
  }
  const lastN = q.match(/\b(last|past|pichle|pichhle) (\d+|two|three|four|five|six|seven|do|teen|char|chaar|panch|paanch) (days|din)\b/);
  if (lastN) {
    const n = Number(lastN[2]) || NUM[lastN[2]];
    return r(days(-n), days(1), `the last ${n} days`);
  }

  // Weeks start on Monday.
  const dow = (new Date(today.getTime() + offsetMin * 60_000).getUTCDay() + 6) % 7;
  const weekStart = days(-dow);
  if (has(/\b(this week|is hafte|iss hafte)\b/)) return r(weekStart, days(1), 'this week');
  if (has(/\b(last week|pichle hafte|pichhle hafte|previous week)\b/)) return r(new Date(weekStart.getTime() - 7 * DAY), weekStart, 'last week');

  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const monthStart = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 1) - offsetMin * 60_000);
  if (has(/\b(this month|is mahine|iss mahine)\b/)) return r(monthStart(y, m), days(1), 'this month');
  if (has(/\b(last month|pichle mahine|pichhle mahine|previous month)\b/)) return r(monthStart(y, m - 1), monthStart(y, m), 'last month');

  const named = q.match(MONTH_RE)?.[1];
  // Some month words are also ordinary words ("may" in English; "jan" and "mar" in Roman Urdu):
  // count those only after in/during/of/mein ("in May", "jan mein" doesn't count).
  const ambiguous = named === 'may' || named === 'jan' || named === 'mar';
  if (named && (!ambiguous || has(new RegExp(`\\b(in|during|of) ${named}\\b`)))) {
    const idx = MONTHS.findIndex((x) => x.startsWith(named.slice(0, 3)));
    const year = idx > m ? y - 1 : y; // a month later than now means last year's
    return r(monthStart(year, idx), monthStart(year, idx + 1), MONTHS[idx][0].toUpperCase() + MONTHS[idx].slice(1));
  }
  return null;
}

/** Minutes east of UTC for an IANA time zone right now ("Asia/Karachi" -> 300). */
export function tzOffset(timezone: string, at = new Date()): number {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortOffset' })
      .formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  } catch {
    return 0;
  }
}
