// Send an approved "Hey Dot, email …" draft from the owner's own Gmail.
// POST { action_id, to: string[] } with the user's auth header.
// Errors the app handles: 401 not signed in, 409 not_connected (no Gmail permission yet), 400 need_address.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (the same OAuth client as Google sign-in).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';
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

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: tok } = await admin.from('google_tokens').select('refresh_token').eq('user_id', user.id).maybeSingle();
    if (!tok) return json({ error: 'not_connected' }, 409);

    const tr = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: Deno.env.get('GOOGLE_CLIENT_ID') ?? '',
        client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '',
        refresh_token: tok.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    const t = await tr.json();
    if (!tr.ok || !t.access_token) {
      console.warn('google token refresh failed', tr.status, t.error);
      // Revoked or expired permission: forget it so the app asks again.
      if (t.error === 'invalid_grant') await admin.from('google_tokens').delete().eq('user_id', user.id);
      return json({ error: 'not_connected' }, 409);
    }
    if (typeof t.scope === 'string' && !t.scope.includes('gmail.send')) return json({ error: 'not_connected' }, 409);

    const d = action.draft ?? {};
    const raw = mimeMessage({ to, subject: d.subject || action.title, body: d.body || '' });
    const sr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' },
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
