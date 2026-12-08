import { assert, assertEquals } from 'jsr:@std/assert';
import { groundedShare, keepGrounded } from './grounding.ts';

const T = `Me: Suno, humein Friday tak enclosure ka test print chahiye.
Hina: Aur Ahmed ko pitch deck Thursday se pehle bhejna hai.
Me: Theek hai, main kal subah 10 baje Bilal ko call karungi.`;
const START = '2026-12-08T10:00:00Z';

Deno.test('quotes from the transcript are grounded, loose spellings included', () => {
  assertEquals(groundedShare('Friday tak enclosure ka test print chahiye', T), 1);
  assert(groundedShare('Ahmed ko pitch deck bejna hai', T) >= 0.75); // "bejna" ~ "bhejna"
  assertEquals(groundedShare('', T), 0);
});

Deno.test('made-up tasks are dropped, real ones kept', () => {
  const kept = keepGrounded([
    { kind: 'task', title: 'Print the enclosure test', said: 'Friday tak enclosure ka test print chahiye' },
    { kind: 'task', title: 'Book flights to Dubai', said: 'book the flights to Dubai tonight' },
    { kind: 'task', title: 'Call Bilal', said: 'kal subah 10 baje Bilal ko call karungi' },
    { kind: 'idea', title: 'No quote given', said: '' },
  ], T, START);
  assertEquals(kept.map((i) => i.title), ['Print the enclosure test', 'Call Bilal', 'No quote given']);
});

Deno.test('people must be named in the transcript, roles are fine', () => {
  const kept = keepGrounded([
    { kind: 'person', title: 'Ahmed' },
    { kind: 'person', title: 'Bilal' },
    { kind: 'person', title: 'Usman' },
    { kind: 'person', title: 'Teacher' },
    { kind: 'topic', title: 'Hardware' },
  ], T, START);
  assertEquals(kept.map((i) => i.title), ['Ahmed', 'Bilal', 'Teacher', 'Hardware']);
});

Deno.test('a due date in the past is cleared, not kept', () => {
  const [a, b] = keepGrounded([
    { kind: 'task', title: 'Old', said: 'test print chahiye', due_at: '2026-12-01T09:00:00+05:00' },
    { kind: 'task', title: 'New', said: 'test print chahiye', due_at: '2026-12-11T09:00:00+05:00' },
  ], T, START);
  assertEquals(a.due_at, null);
  assertEquals(b.due_at, '2026-12-11T09:00:00+05:00');
});
