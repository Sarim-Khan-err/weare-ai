import { assertEquals, assertThrows } from 'jsr:@std/assert';
import { calendarEvent } from './event.ts';

Deno.test('a meeting with guests gets a Meet link and invites', () => {
  const e = calendarEvent('Meet Ali', 'set a meeting with Ali Friday 3pm', { when: '2026-12-11T15:00:00+05:00', minutes: 60 }, ['ali@x.com', 'bad']);
  assertEquals(e.start.dateTime, '2026-12-11T10:00:00.000Z');
  assertEquals(e.end.dateTime, '2026-12-11T11:00:00.000Z');
  assertEquals(e.attendees, [{ email: 'ali@x.com' }]);
  assertEquals(!!e.conferenceData, true);
});

Deno.test('a reminder for yourself at a place has no Meet link', () => {
  const e = calendarEvent('Dentist', 'dentist Friday 3', { when: '2026-12-11T15:00:00+05:00', where: 'City Clinic' }, []);
  assertEquals(e.location, 'City Clinic');
  assertEquals(e.conferenceData, undefined);
  assertEquals(e.end.dateTime, '2026-12-11T10:30:00.000Z');
});

Deno.test('no time means the owner must pick one', () => {
  assertThrows(() => calendarEvent('x', 'x', { when: null }, []), Error, 'need_time');
});
