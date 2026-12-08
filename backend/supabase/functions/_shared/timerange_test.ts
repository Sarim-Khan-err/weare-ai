import { assertEquals } from 'jsr:@std/assert';
import { timeRange } from './timerange.ts';

// Wednesday 9 Dec 2026, 3 PM in Pakistan (UTC+5).
const NOW = new Date('2026-12-09T10:00:00Z');
const PK = 300;
const span = (q: string) => {
  const r = timeRange(q, NOW, PK);
  return r && [r.from.toISOString(), r.to.toISOString(), r.label];
};

Deno.test('no time words: search everything', () => {
  assertEquals(timeRange('what did Ahmed say about the deck?', NOW, PK), null);
  assertEquals(timeRange('aaj kal kya chal raha hai', NOW, PK), null); // "aaj kal" = these days
  assertEquals(timeRange('what may I have missed', NOW, PK), null); // "may" the verb
});

Deno.test('today and yesterday use local midnight, in English and Roman Urdu', () => {
  assertEquals(span('what happened today'), ['2026-12-08T19:00:00.000Z', '2026-12-09T19:00:00.000Z', 'today']);
  assertEquals(span('aaj kya hua'), ['2026-12-08T19:00:00.000Z', '2026-12-09T19:00:00.000Z', 'today']);
  assertEquals(span('what did Bilal say yesterday?')?.[2], 'yesterday');
  assertEquals(span('kal kya hua tha')?.[2], 'yesterday');
  assertEquals(span('parson ki meeting')?.[2], 'the day before yesterday');
});

Deno.test('days ago and the last N days', () => {
  assertEquals(span('3 days ago')?.slice(0, 2), ['2026-12-05T19:00:00.000Z', '2026-12-06T19:00:00.000Z']);
  assertEquals(span('teen din pehle')?.[2], '3 days ago');
  assertEquals(span('in the last 7 days')?.slice(0, 1), ['2026-12-01T19:00:00.000Z']);
});

Deno.test('weeks start on Monday', () => {
  assertEquals(span('this week')?.slice(0, 1), ['2026-12-06T19:00:00.000Z']); // Mon 7 Dec, local midnight
  assertEquals(span('pichle hafte kya decide hua')?.slice(0, 2), ['2026-11-29T19:00:00.000Z', '2026-12-06T19:00:00.000Z']);
});

Deno.test('months: last month, this month, and named months', () => {
  assertEquals(span('what did I decide about pricing last month?'), ['2026-10-31T19:00:00.000Z', '2026-11-30T19:00:00.000Z', 'last month']);
  assertEquals(span('pichle mahine')?.[2], 'last month');
  assertEquals(span('this month')?.slice(0, 1), ['2026-11-30T19:00:00.000Z']);
  assertEquals(span('meetings in November')?.[2], 'November');
  assertEquals(span('what happened in may')?.slice(0, 1), ['2026-04-30T19:00:00.000Z']);
});

Deno.test('time zone offsets from the phone', async () => {
  const { tzOffset } = await import('./timerange.ts');
  assertEquals(tzOffset('Asia/Karachi', NOW), 300);
  assertEquals(tzOffset('Asia/Kolkata', NOW), 330);
  assertEquals(tzOffset('UTC', NOW), 0);
  assertEquals(tzOffset('America/New_York', NOW), -300);
  assertEquals(tzOffset('Not/AZone', NOW), 0);
});
