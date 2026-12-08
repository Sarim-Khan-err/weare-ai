/** Pure planning for "Delete moment" and "Forget the last …": what to remove. No I/O here so it's testable. */

export type ForgettableSegment = { id: string; started_at: string; audio_path: string | null };

export type ForgetPlan = {
  /** Segment rows to delete. */
  segmentIds: string[];
  /** Audio files still in storage (unprocessed or failed recordings). */
  audioPaths: string[];
  /** Local days whose saved day summary now mentions forgotten things, so it must be dropped. */
  days: string[];
};

export function planForget(
  segments: ForgettableSegment[],
  dayKey: (d: Date) => string,
): ForgetPlan {
  return {
    segmentIds: segments.map((s) => s.id),
    audioPaths: segments.flatMap((s) => (s.audio_path ? [s.audio_path] : [])),
    days: [...new Set(segments.map((s) => dayKey(new Date(s.started_at))))],
  };
}

/** The moment "forget the last N minutes" reaches back to. */
export function forgetSince(minutes: number, now: Date = new Date()): Date {
  if (!(minutes > 0)) throw new Error('Pick how much to forget.');
  return new Date(now.getTime() - minutes * 60_000);
}
