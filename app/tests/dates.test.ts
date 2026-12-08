import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayKey, dayLabel, dueLabel } from '../src/lib/dates.ts';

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

describe('dueLabel', () => {
  const now = new Date(2026, 11, 9, 12, 0); // Wed 9 Dec, noon
  it('marks past due times as overdue', () => {
    assert.equal(dueLabel(new Date(2026, 11, 8, 9, 0), now).overdue, true);
    assert.match(dueLabel(new Date(2026, 11, 8, 9, 0), now).text, /^Overdue · /);
    assert.equal(dueLabel(new Date(2026, 11, 9, 9, 0), now).overdue, true);
  });
  it('says Today and Tomorrow, then a short date', () => {
    assert.match(dueLabel(new Date(2026, 11, 9, 17, 0), now).text, /^Today · /);
    assert.match(dueLabel(new Date(2026, 11, 10, 10, 0), now).text, /^Tomorrow · /);
    const later = dueLabel(new Date(2026, 11, 11, 9, 0), now);
    assert.equal(later.overdue, false);
    assert.doesNotMatch(later.text, /^(Today|Tomorrow|Overdue)/);
  });
});
