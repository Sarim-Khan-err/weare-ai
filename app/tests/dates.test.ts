import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayKey, dayLabel } from '../src/lib/dates.ts';

describe('dayKey', () => {
  it('uses the local calendar day, zero-padded', () => {
    assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
    assert.equal(dayKey(new Date(2026, 11, 1, 0, 1)), '2026-12-01');
  });
});

describe('dayLabel', () => {
  const now = new Date(2026, 11, 1, 18, 0); // Tue 1 Dec 2026, 6pm

  it('says Today for any time today', () => {
    assert.equal(dayLabel(new Date(2026, 11, 1, 0, 5), now), 'Today');
  });

  it('says Yesterday across a month boundary', () => {
    assert.equal(dayLabel(new Date(2026, 10, 30, 22, 0), now), 'Yesterday');
  });

  it('uses a short date for older days', () => {
    const label = dayLabel(new Date(2026, 10, 28), now);
    assert.notEqual(label, 'Today');
    assert.notEqual(label, 'Yesterday');
    assert.match(label, /28/);
  });
});
