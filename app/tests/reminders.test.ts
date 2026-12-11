import assert from 'node:assert/strict';
import { test } from 'node:test';

import { diffReminders, planBrief, planReminders, reminderId } from '../src/lib/reminder-plan.ts';

const now = new Date('2026-12-08T14:00:00Z');
const task = (id: string, due: string | null, done = false) => ({ id, title: `Task ${id}`, due_at: due, done });

test('schedules open tasks due in the future, soonest first', () => {
  const plan = planReminders([
    task('b', '2026-12-11T04:00:00Z'),
    task('a', '2026-12-09T05:00:00Z'),
    task('done', '2026-12-10T04:00:00Z', true),
    task('past', '2026-12-08T13:00:00Z'),
    task('none', null),
  ], now);
  assert.deepEqual(plan.map((r) => r.id), [reminderId('a'), reminderId('b')]);
  assert.equal(plan[0].title, 'Task a');
  assert.equal(plan[0].at, Date.parse('2026-12-09T05:00:00Z'));
});

test('ignores far-future tasks and caps the count', () => {
  assert.equal(planReminders([task('far', '2027-03-01T04:00:00Z')], now).length, 0);
  const many = Array.from({ length: 100 }, (_, i) => task(`t${i}`, new Date(now.getTime() + (i + 1) * 3_600_000).toISOString()));
  assert.equal(planReminders(many, now).length, 50);
});

test('diff cancels stale or moved reminders and adds new ones, leaving others alone', () => {
  const want = planReminders([task('a', '2026-12-09T05:00:00Z'), task('b', '2026-12-11T04:00:00Z')], now);
  const have = [
    { id: reminderId('a'), at: Date.parse('2026-12-09T05:00:00Z') }, // unchanged
    { id: reminderId('b'), at: Date.parse('2026-12-10T04:00:00Z') }, // moved
    { id: reminderId('gone'), at: Date.parse('2026-12-09T06:00:00Z') }, // task done or deleted
    { id: 'something-else', at: 0 }, // not ours
  ];
  const { cancel, add } = diffReminders(want, have);
  assert.deepEqual(cancel.sort(), [reminderId('b'), reminderId('gone')].sort());
  assert.deepEqual(add.map((r) => r.id), [reminderId('b')]);
});

test('morning brief: today, overdue and what others owe', () => {
  const now = new Date(2026, 11, 11, 22, 0); // Fri 22:00 local
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  const b = planBrief([
    { title: 'Call Hamza', due_at: at(12, 15) },
    { title: 'Send deck', due_at: at(9, 9) },
    { title: 'Signed contract', due_at: null, owed: 'them', who: 'Sara' },
    { title: 'Next week thing', due_at: at(20, 9) },
  ], now);
  assert.equal(b?.at, new Date(2026, 11, 12, 8).getTime());
  assert.equal(b?.title, '1 thing for today');
  assert.equal(b?.body, 'Today: Call Hamza · 1 overdue · Waiting on Sara: Signed contract');
  assert.equal(planBrief([{ title: 'Later', due_at: at(20, 9) }], now), null);
});
