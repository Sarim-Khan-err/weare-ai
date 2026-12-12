import { assertEquals } from 'jsr:@std/assert@1';

import { briefFor, meetingPeople } from './briefs.ts';

Deno.test('meeting people come from guests and the title, not the owner or filler words', () => {
  assertEquals(meetingPeople('Meeting with Ali', [{ email: 'me@x.com' }, { name: 'Sara Khan', email: 's@x.com' }], 'me@x.com'), ['Sara', 'Ali']);
  assertEquals(meetingPeople('Weekly sync', [{ email: 'hamza.r@startup.io' }]), ['Hamza']);
  assertEquals(meetingPeople('Dentist', []), ['Dentist']);
});

Deno.test('a brief lists what each side owes and the last talk; nothing known means no brief', () => {
  const m = { id: 'e1', title: 'Call with Ali', at: '2026-12-13T10:00:00Z', people: ['Ali'] };
  const mems = [
    { title: 'Send Ali the contract', details: null, owed: 'me', who: null, done: false },
    { title: 'Transfer ticket money', details: null, owed: 'them', who: 'Ali', done: false },
    { title: 'Book venue with Ali', details: null, owed: 'me', who: null, done: true },
    { title: 'Call Bilal', details: null, owed: 'me', who: null, done: false },
  ];
  const moments = [
    { started_at: '2026-12-10T10:00:00Z', summary: 'Talked with Ali about the launch.' },
    { started_at: '2026-12-11T10:00:00Z', summary: 'Ali agreed to move the launch to March.' },
  ];
  assertEquals(briefFor(m, mems, moments)?.body,
    'You owe: Send Ali the contract. They owe: Transfer ticket money. Last time: Ali agreed to move the launch to March.');
  assertEquals(briefFor({ ...m, people: ['Zara'] }, mems, moments), null);
});
