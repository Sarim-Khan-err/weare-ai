// Briefs for meetings in the next 24 hours: Google Calendar events (when connected) and events Dot heard
// about. The app schedules each one as a notification ten minutes before. GET with the user's auth header.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';
import { briefFor, meetingPeople, type Meeting } from '../_shared/briefs.ts';
import { googleAccess, NotConnected } from '../_shared/google.ts';

const DAY = 86_400_000;

async function calendarMeetings(userId: string, ownEmail: string, from: Date, to: Date): Promise<Meeting[]> {
  let access: string;
  try {
    access = await googleAccess(userId, 'calendar');
  } catch (e) {
    if (e instanceof NotConnected) return [];
    throw e;
  }
  const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '10' });
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok) {
    console.warn('calendar list failed', r.status);
    return [];
  }
  const { items = [] } = await r.json();
  // deno-lint-ignore no-explicit-any
  return items.filter((e: any) => e.start?.dateTime && e.status !== 'cancelled').map((e: any) => ({
    id: `g-${e.id}`,
    title: e.summary ?? 'Meeting',
    at: new Date(e.start.dateTime).toISOString(),
    // deno-lint-ignore no-explicit-any
    people: meetingPeople(e.summary ?? '', (e.attendees ?? []).map((a: any) => ({ name: a.displayName, email: a.email })), ownEmail),
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: u, error } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (error || !u.user) return json({ error: 'Unauthorized' }, 401);

    const now = new Date();
    const until = new Date(now.getTime() + DAY);
    const [fromGoogle, heard] = await Promise.all([
      calendarMeetings(u.user.id, u.user.email ?? '', now, until),
      db.from('memories').select('id, title, due_at').eq('kind', 'event').gt('due_at', now.toISOString())
        .lt('due_at', until.toISOString()).limit(10),
    ]);
    const meetings: Meeting[] = [...fromGoogle];
    for (const e of heard.data ?? []) {
      // Skip an event Dot heard about that is already on the calendar at the same time.
      if (meetings.some((m) => Math.abs(Date.parse(m.at) - Date.parse(e.due_at)) < 30 * 60_000)) continue;
      meetings.push({ id: `m-${e.id}`, title: e.title, at: new Date(e.due_at).toISOString(), people: meetingPeople(e.title, []) });
    }
    if (!meetings.length) return json({ briefs: [] });

    const since = new Date(now.getTime() - 60 * DAY).toISOString();
    const [mems, moments] = await Promise.all([
      db.from('memories').select('title, details, owed, who, done').eq('kind', 'task').gte('created_at', since).limit(500),
      db.from('segments').select('started_at, summary').not('summary', 'is', null).gte('started_at', since)
        .order('started_at', { ascending: false }).limit(300),
    ]);
    const briefs = meetings.slice(0, 6).map((m) => briefFor(m, mems.data ?? [], moments.data ?? [])).filter(Boolean);
    return json({ briefs });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
