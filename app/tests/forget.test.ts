import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { forgetSince, planForget } from '../src/lib/forget-plan.ts';

const key = (d: Date) => d.toISOString().slice(0, 10);

describe('planForget', () => {
  it('collects ids, only the audio still stored, and each affected day once', () => {
    const plan = planForget(
      [
        { id: 'a', started_at: '2026-12-08T09:00:00Z', audio_path: null },
        { id: 'b', started_at: '2026-12-08T10:00:00Z', audio_path: 'u/b.m4a' },
        { id: 'c', started_at: '2026-12-07T23:00:00Z', audio_path: null },
      ],
      key,
    );
    assert.deepEqual(plan.segmentIds, ['a', 'b', 'c']);
    assert.deepEqual(plan.audioPaths, ['u/b.m4a']);
    assert.deepEqual(plan.days, ['2026-12-08', '2026-12-07']);
  });

  it('is empty for nothing to forget', () => {
    assert.deepEqual(planForget([], key), { segmentIds: [], audioPaths: [], days: [] });
  });
});

describe('forgetSince', () => {
  it('reaches back the given minutes', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    assert.equal(forgetSince(120, now).toISOString(), '2026-12-08T10:00:00.000Z');
  });
  it('refuses zero or negative', () => {
    assert.throws(() => forgetSince(0));
    assert.throws(() => forgetSince(-5));
  });
});
