import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looseEnds, isEmpty } from '../src/lib/loose-ends.ts';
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
