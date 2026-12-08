import { assertEquals, assertStringIncludes } from 'jsr:@std/assert';
import { calendarContext, fixWeekday, offsetLabel } from './calendar.ts';

Deno.test('offset labels', () => {
  assertEquals(offsetLabel(300), '+05:00');
  assertEquals(offsetLabel(-330), '-05:30');
  assertEquals(offsetLabel(0), '+00:00');
});

Deno.test('Pakistan evening, Tuesday 8 Dec 2026: Friday is the 11th, Thursday the 10th', () => {
  const c = calendarContext('2026-12-08T13:09:00Z', 300);
  assertStringIncludes(c, 'It is now Tuesday 8 December 2026, 6:09 PM local time (UTC+05:00)');
  assertStringIncludes(c, 'Wednesday 2026-12-09 (tomorrow)');
  assertStringIncludes(c, 'Thursday 2026-12-10');
  assertStringIncludes(c, 'Friday 2026-12-11');
});

Deno.test('after local midnight the local date wins over the UTC date', () => {
  // 20:30 UTC on Tue = 01:30 Wed in Pakistan.
  const c = calendarContext('2026-12-08T20:30:00Z', 300);
  assertStringIncludes(c, 'It is now Wednesday 9 December 2026, 1:30 AM');
  assertStringIncludes(c, 'Thursday 2026-12-10 (tomorrow)');
});

Deno.test('a due date on the wrong weekday is moved to the weekday that was said', () => {
  const at = '2026-12-08T13:16:00Z'; // Tue 8 Dec, Pakistan
  // Model put "by Friday" on tomorrow: correct it to Friday 11th, keeping the time.
  assertEquals(fixWeekday('Complete enclosure test print', 'Needed by Friday', '2026-12-09T09:00:00+05:00', at, 300), '2026-12-11T09:00:00+05:00');
  // Already right: unchanged.
  assertEquals(fixWeekday('Zaynab birthday', 'on Saturday', '2026-12-12T09:00:00+05:00', at, 300), '2026-12-12T09:00:00+05:00');
  // No weekday said ("tomorrow"): trust the model.
  assertEquals(fixWeekday('Call Bilal', 'tomorrow at 10', '2026-12-09T10:00:00+05:00', at, 300), '2026-12-09T10:00:00+05:00');
  // Two different weekdays: ambiguous, leave it.
  assertEquals(fixWeekday('Ship', 'Thursday or Friday', '2026-12-09T09:00:00+05:00', at, 300), '2026-12-09T09:00:00+05:00');
  // Roman Urdu day name, and a UTC timestamp from the model.
  assertEquals(fixWeekday('Print', 'jumma tak', '2026-12-09T04:00:00Z', at, 300), '2026-12-11T09:00:00+05:00');
  // Null stays null.
  assertEquals(fixWeekday('Idea', 'Friday', null, at, 300), null);
});

Deno.test('"agle hafte" (next week) is not read as Saturday', () => {
  assertEquals(fixWeekday('Meet', 'agle hafte', '2026-12-15T09:00:00+05:00', '2026-12-08T13:16:00Z', 300), '2026-12-15T09:00:00+05:00');
});
