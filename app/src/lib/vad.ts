/**
 * Voice-activity detection from the mic's level alone (Android's MediaRecorder gives a peak level per
 * read, not the raw audio), built so steady noise doesn't count as speech.
 *
 * Plain loudness ("louder than the room = speech") fires on fans, traffic, AC hum and engine noise and
 * misses quiet voices. Speech has a rhythm: syllables and words come 3-8 times a second, so its level
 * keeps rising and falling by several dB, with short dips between words. Steady noise stays flat. So a
 * stretch counts as speech only when it is (1) clearly above the room's noise floor and (2) moving
 * like speech: enough spread in level and enough dips inside a ~2 s window.
 *
 * Feed it one peak level (dBFS) per FRAME_MS. Pure and deterministic, so it is unit-tested.
 * TV and music that contain voices still pass here on purpose; the server drops media-only moments.
 */
export const FRAME_MS = 200;
const WINDOW = 10; // 2 s of frames
const FLOOR_WINDOW = 150; // 30 s of frames for the noise floor
const MARGIN_DB = 9; // a frame this far above the floor is "loud"
const ABS_FLOOR_DB = -55; // never treat anything quieter than this as loud
const MIN_SPREAD_DB = 3.5; // speech level moves at least this much (standard deviation) in a window
const DIP_DB = 6; // a frame this far under the window's peak is a gap between words
const MIN_DIPS = 1; // gaps between words: loud, then a dip, then loud again (a step up or down isn't one)
const MIN_LOUD = 3; // loud frames needed in a window (0.6 s)
const HANGOVER = 3; // frames still counted as speech after it stops (bridges short pauses)

export type VadState = {
  levels: number[]; // last WINDOW levels
  floorLevels: number[]; // last FLOOR_WINDOW levels, for the noise floor
  hang: number;
};

export function newVad(): VadState {
  return { levels: [], floorLevels: [], hang: 0 };
}

/** The room's noise floor: a low percentile of the last 30 s, so speech doesn't drag it up. */
export function noiseFloor(levels: number[]): number {
  if (!levels.length) return -60;
  const sorted = [...levels].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.15)];
}

function spread(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

/** Count loud -> dip -> loud patterns: the gaps between words. A noise that switches on has none. */
function valleys(w: number[], loudAt: number, dipAt: number): number {
  let n = 0;
  let seenLoud = false;
  let inDip = false;
  for (const x of w) {
    if (x < dipAt) {
      if (seenLoud) inDip = true;
    } else if (x > loudAt) {
      if (inDip) n++;
      seenLoud = true;
      inDip = false;
    }
  }
  return n;
}

/** Add one frame's level; returns whether this frame counts as speech. Mutates `s`. */
export function vadStep(s: VadState, level: number): boolean {
  const db = Number.isFinite(level) ? Math.max(level, -100) : -100;
  s.levels.push(db);
  if (s.levels.length > WINDOW) s.levels.shift();
  s.floorLevels.push(db);
  if (s.floorLevels.length > FLOOR_WINDOW) s.floorLevels.shift();

  const floor = noiseFloor(s.floorLevels);
  const loudAt = Math.max(ABS_FLOOR_DB, floor + MARGIN_DB);
  const w = s.levels;
  const loud = w.filter((x) => x > loudAt).length;
  const peak = Math.max(...w);
  const dips = valleys(w, loudAt, peak - DIP_DB);
  const speechy = w.length >= 5 && loud >= MIN_LOUD && dips >= MIN_DIPS && spread(w) >= MIN_SPREAD_DB && db > loudAt - DIP_DB;

  if (speechy) s.hang = HANGOVER;
  else if (s.hang > 0) s.hang--;
  return speechy || s.hang > 0;
}
