import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { oldestFirst, parseOutboxEntry } from '../src/lib/outbox-entry.ts';

const good = {
  id: '3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  startedAt: '2026-12-08T10:00:00.000Z',
  endedAt: '2026-12-08T10:05:00.000Z',
  mode: 'always_on',
  ext: 'm4a',
};

describe('parseOutboxEntry', () => {
  it('reads a valid entry', () => {
    assert.deepEqual(parseOutboxEntry(JSON.stringify(good)), good);
  });
  it('rejects damaged files', () => {
    assert.equal(parseOutboxEntry('{not json'), null);
    assert.equal(parseOutboxEntry(JSON.stringify({ ...good, id: '../../etc' })), null);
    assert.equal(parseOutboxEntry(JSON.stringify({ ...good, ext: 'm4a/../x' })), null);
    assert.equal(parseOutboxEntry(JSON.stringify({ ...good, endedAt: '2026-12-08T09:00:00Z' })), null);
    assert.equal(parseOutboxEntry(JSON.stringify({ ...good, startedAt: 'yesterday' })), null);
  });
});

describe('oldestFirst', () => {
  it('sends the earliest recording first', () => {
    const later = { ...good, id: 'b', startedAt: '2026-12-08T11:00:00Z' };
    const earlier = { ...good, id: 'a', startedAt: '2026-12-08T09:00:00Z' };
    assert.deepEqual(oldestFirst([later, earlier]).map((e) => e.id), ['a', 'b']);
  });
});
