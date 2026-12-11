// Send an approved "Hey Dot, email …" draft from the owner's own Gmail.
// POST { action_id, to: string[], body?: string (the owner's edit) } with the user's auth header.
// Errors the app handles: 401 not signed in, 409 not_connected (no Gmail permission yet), 400 need_address.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';
import { googleAccess, NotConnected } from '../_shared/google.ts';
import { mimeMessage, validEmails } from '../_shared/mail.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: u, error: uErr } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (uErr || !u.user) return json({ error: 'Unauthorized' }, 401);
    const user = u.user;

    const body = await req.json();
    const to = validEmails(Array.isArray(body.to) ? body.to : []);
    if (!to.length) return json({ error: 'need_address' }, 400);

    // RLS: only the caller's own action, and only one still waiting for approval.
    const { data: action } = await db.from('actions').select('id, kind, title, draft, status')
      .eq('id', String(body.action_id ?? '')).maybeSingle();
    if (!action || action.kind !== 'email') return json({ error: 'No such email' }, 404);
    if (action.status !== 'proposed' && action.status !== 'approved') return json({ error: 'Already handled' }, 409);

    let access: string;
    try {
      access = await googleAccess(user.id, 'gmail');
    } catch (e) {
      if (e instanceof NotConnected) return json({ error: 'not_connected' }, 409);
      throw e;
    }

    const d = { ...(action.draft ?? {}), ...(typeof body.body === 'string' ? { body: body.body.slice(0, 20000) } : {}) };
    const raw = mimeMessage({ to, subject: d.subject || action.title, body: d.body || '' });
    const sr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    });
    if (!sr.ok) {
      const err = await sr.text();
      console.error('gmail send failed', sr.status, err.slice(0, 300));
      return json({ error: sr.status === 403 ? 'not_connected' : `Gmail ${sr.status}` }, sr.status === 403 ? 409 : 502);
    }

    await db.from('actions').update({
      status: 'done', decided_at: new Date().toISOString(), result: `Sent from Gmail to ${to.join(', ')}`,
      draft: { ...d, to },
    }).eq('id', action.id);
    return json({ sent: true, to });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
