// Put an approved "Hey Dot, set a meeting …" draft on the owner's Google Calendar, inviting guests.
// POST { action_id, guests: string[], when?: ISO } with the user's auth header.
// Errors the app handles: 409 not_connected (no Calendar permission yet), 400 need_time.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';
import { calendarEvent } from '../_shared/event.ts';
import { googleAccess, NotConnected } from '../_shared/google.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: u, error: uErr } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (uErr || !u.user) return json({ error: 'Unauthorized' }, 401);

    const body = await req.json();
    const { data: action } = await db.from('actions').select('id, kind, title, said, draft, status')
      .eq('id', String(body.action_id ?? '')).maybeSingle();
    if (!action || action.kind !== 'calendar') return json({ error: 'No such event' }, 404);
    if (action.status !== 'proposed' && action.status !== 'approved') return json({ error: 'Already handled' }, 409);

    const d = { ...(action.draft ?? {}), ...(typeof body.when === 'string' ? { when: body.when } : {}) };
    let event;
    try {
      event = calendarEvent(action.title, action.said, d, Array.isArray(body.guests) ? body.guests : []);
    } catch {
      return json({ error: 'need_time' }, 400);
    }

    let access: string;
    try {
      access = await googleAccess(u.user.id, 'calendar');
    } catch (e) {
      if (e instanceof NotConnected) return json({ error: 'not_connected' }, 409);
      throw e;
    }

    const invite = event.attendees?.length ? 'all' : 'none';
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=${invite}&conferenceDataVersion=1`,
      { method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' }, body: JSON.stringify(event) },
    );
    if (!res.ok) {
      const err = await res.text();
      console.error('calendar insert failed', res.status, err.slice(0, 300));
      return json({ error: res.status === 403 ? 'not_connected' : `Calendar ${res.status}` }, res.status === 403 ? 409 : 502);
    }
    const made = await res.json();
    const guests = (event.attendees ?? []).map((a) => a.email);
    await db.from('actions').update({
      status: 'done', decided_at: new Date().toISOString(),
      result: guests.length ? `On your calendar; invited ${guests.join(', ')}` : 'On your calendar',
      draft: { ...d, to: guests, link: made.htmlLink, meet: made.hangoutLink ?? null },
    }).eq('id', action.id);
    return json({ added: true, link: made.htmlLink, meet: made.hangoutLink ?? null, guests });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
