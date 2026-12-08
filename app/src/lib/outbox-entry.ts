/** Shape of a queued recording's metadata file. Pure, so it's testable without a phone. */
export type OutboxEntry = { id: string; startedAt: string; endedAt: string; mode: string; ext: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parse a metadata file; null if it's damaged (then the recording can't be placed in time). */
export function parseOutboxEntry(text: string): OutboxEntry | null {
  try {
    const e = JSON.parse(text) as Partial<OutboxEntry>;
    if (typeof e.id !== 'string' || !UUID.test(e.id)) return null;
    if (typeof e.mode !== 'string' || typeof e.ext !== 'string' || !/^[a-z0-9]{2,5}$/.test(e.ext)) return null;
    const start = Date.parse(String(e.startedAt));
    const end = Date.parse(String(e.endedAt));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
    return { id: e.id, startedAt: String(e.startedAt), endedAt: String(e.endedAt), mode: e.mode, ext: e.ext };
  } catch {
    return null;
  }
}

/** Oldest first, so the day fills in in order when the connection comes back. */
export function oldestFirst(entries: OutboxEntry[]): OutboxEntry[] {
  return [...entries].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}
