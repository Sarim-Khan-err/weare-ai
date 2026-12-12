import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeUpcoming, looseEnds, isEmpty, withWho, draftPrompt } from '../src/lib/loose-ends.ts';
import type { Memory } from '../src/lib/timeline.ts';

const m = (p: Partial<Memory>): Memory => ({ id: Math.random().toString(), kind: 'task', title: 'x', details: null, due_at: null, done: false, ...p });

test('splits promises both ways and decisions', () => {
  const l = looseEnds([
    m({ title: 'Send Ali the deck', owed: 'me' }),
    m({ title: 'Send the contract', owed: 'them', who: 'Sara' }),
    m({ kind: 'decision', title: 'Launch moves to March' }),
    m({ kind: 'idea', title: 'Podcast' }),
  ]);
  assert.deepEqual(l.mine.map((x) => x.title), ['Send Ali the deck']);
  assert.deepEqual(l.theirs.map((x) => x.who), ['Sara']);
  assert.deepEqual(l.decided.map((x) => x.title), ['Launch moves to March']);
});

test('done tasks drop out; tasks without owed count as mine; repeats merge', () => {
  const l = looseEnds([
    m({ title: 'Call Bilal', done: true }),
    m({ title: 'Book the room' }),
    m({ title: 'book the room ' }),
  ]);
  assert.deepEqual(l.mine.map((x) => x.title), ['Book the room']);
  assert.equal(l.theirs.length, 0);
});

test('empty day', () => assert.ok(isEmpty(looseEnds([]))));

test('promises with an unknown owner go to unsure, not mine', () => {
  const l = looseEnds([m({ title: 'Call landlord', owed: 'unknown' })]);
  assert.equal(l.mine.length, 0);
  assert.equal(l.unsure.length, 1);
});

test('who is not repeated when the title already names them', () => {
  assert.equal(withWho('Call landlord', 'landlord'), 'Call landlord');
  assert.equal(withWho('Send the deck', 'Sara'), 'Send the deck (Sara)');
});

test('upcoming drops repeats of the same task within a few days', () => {
  const d = dedupeUpcoming([{ title: 'Call Bilal', due_at: '2026-12-09T04:00:00Z' }, { title: 'call bilal ', due_at: '2026-12-09T09:00:00Z' }, { title: 'Call Bilal', due_at: '2026-12-10T04:00:00Z' }]);
  assert.equal(d.length, 1);
});

test('misheard repeats of a task show once', () => {
  const d = (title: string, day: string) => ({ title, due_at: `2026-12-${day}T09:00:00Z` });
  const out = dedupeUpcoming([d('Call Bilal', '09'), d('Call Pilal', '09'), d('Call Pilat', '10'), d('Call Hamza', '09'),
    d('Send pitch deck to Ahmed', '10'), d('Send pitch tech to Ahmad', '10'), d('Call Bilal', '20')]);
  assert.deepEqual(out.map((t) => t.title), ['Call Bilal', 'Call Hamza', 'Send pitch deck to Ahmed', 'Call Bilal']);
});

test('only promises Dot can draft get a Draft button', () => {
  assert.equal(draftPrompt('Send Ali the contract'), 'Draft an email: send Ali the contract');
  assert.equal(draftPrompt('Follow up with the investors'), 'Draft an email: follow up with the investors');
  assert.equal(draftPrompt('Buy groceries'), null);
  assert.equal(draftPrompt('Send the report'), null);
});
