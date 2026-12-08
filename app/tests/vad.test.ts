import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FRAME_MS, newVad, noiseFloor, vadStep } from '../src/lib/vad.ts';

// Deterministic "random" so tests never flake.
function rng(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/** Speech-like levels: syllable peaks with dips between words, around `center` dB. */
function speech(n: number, center: number, seed = 1) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => center + (i % 3 === 2 ? -14 - r() * 6 : r() * 6 - 2));
}
const steady = (n: number, center: number, jitter = 1, seed = 2) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => center + (r() * 2 - 1) * jitter);
};
const speechMs = (levels: number[]) => {
  const s = newVad();
  return levels.filter((l) => vadStep(s, l)).length * FRAME_MS;
};

describe('voice activity', () => {
  it('ignores silence', () => {
    assert.equal(speechMs(steady(300, -70)), 0);
  });

  it('ignores steady noise like a fan, AC or traffic, even when loud', () => {
    assert.equal(speechMs([...steady(50, -70), ...steady(300, -32, 1.5)]), 0);
  });

  it('ignores a steady loud hum after a quiet room', () => {
    assert.ok(speechMs([...steady(150, -65), ...steady(150, -30, 1)]) <= 1000);
  });

  it('hears conversation over a quiet room', () => {
    const ms = speechMs([...steady(50, -65), ...speech(150, -28)]);
    assert.ok(ms >= 25_000, `heard ${ms} ms of 30 s`);
  });

  it('hears a quiet voice that loudness alone would miss', () => {
    const ms = speechMs([...steady(100, -72), ...speech(100, -48)]);
    assert.ok(ms >= 15_000, `heard ${ms} ms of 20 s`);
  });

  it('hears speech over steady background noise (a cafe hum)', () => {
    const ms = speechMs([...steady(100, -45, 1.5), ...speech(100, -26)]);
    assert.ok(ms >= 15_000, `heard ${ms} ms of 20 s`);
  });

  it('keeps a short command: "Remind me to call Ammi" (about 1.6 s)', () => {
    const ms = speechMs([...steady(100, -65), ...speech(8, -28), ...steady(20, -65)]);
    assert.ok(ms >= 1_200, `heard ${ms} ms`);
  });

  it('noise floor is a low percentile, not dragged up by speech', () => {
    assert.ok(noiseFloor([...steady(100, -60), ...speech(50, -25)]) < -55);
  });
});
