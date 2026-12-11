// A Google Calendar event from an approved "Hey Dot, set a meeting …" draft.
import { validEmails } from './mail.ts';

export type EventDraft = { when?: string | null; minutes?: number; where?: string; to?: string[] };

export function calendarEvent(title: string, said: string, d: EventDraft, guests: string[]) {
  const start = new Date(String(d.when ?? ''));
  if (isNaN(start.getTime())) throw new Error('need_time');
  const minutes = Number(d.minutes) > 0 ? Math.min(Number(d.minutes), 12 * 60) : 30;
  const end = new Date(start.getTime() + minutes * 60_000);
  const where = (d.where ?? '').trim();
  const meet = /google meet|video call|online/i.test(where);
  const attendees = validEmails(guests).map((email) => ({ email }));
  return {
    summary: title,
    description: `Added by Dot. You said: “${said}”`,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    ...(where && !meet ? { location: where } : {}),
    ...(attendees.length ? { attendees } : {}),
    // A Meet link when asked for, or when inviting people with no place given.
    ...(meet || (attendees.length && !where)
      ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
      : {}),
    reminders: { useDefault: true },
  };
}
