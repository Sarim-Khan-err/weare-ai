import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { momentText } from '../src/lib/share-text.ts';

describe('momentText', () => {
  it('lists summary, tasks, ideas and people', () => {
    const text = momentText({
      started_at: '2026-12-08T10:00:00Z',
      summary: 'Planned the enclosure test print.',
      memories: [
        { kind: 'task', title: 'Send Ahmed the pitch deck', details: null, due_at: '2026-12-10T09:00:00Z', done: false },
        { kind: 'task', title: 'Call Bilal', details: null, due_at: null, done: true },
        { kind: 'idea', title: 'Hackathon at NUST', details: null, due_at: null, done: false },
        { kind: 'person', title: 'Ahmed', details: null, due_at: null, done: false },
        { kind: 'person', title: 'Ahmed', details: null, due_at: null, done: false },
        { kind: 'topic', title: 'Hardware', details: null, due_at: null, done: false },
      ],
    });
    assert.match(text, /^Notes · /);
    assert.match(text, /Planned the enclosure test print\./);
    assert.match(text, /• Send Ahmed the pitch deck \(by /);
    assert.match(text, /✓ Call Bilal/);
    assert.match(text, /Ideas:\n• Hackathon at NUST/);
    assert.match(text, /With: Ahmed$/);
    assert.doesNotMatch(text, /Hardware/);
  });

  it('works with nothing but a time', () => {
    assert.equal(momentText({ started_at: '2026-12-08T10:00:00Z', summary: null, memories: [] }).split('\n').length, 1);
  });
});
