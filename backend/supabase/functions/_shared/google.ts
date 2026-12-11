// The owner's Google access (Gmail send, Calendar events), from the refresh token saved at "Connect Google".
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (the same web client as Google sign-in).
import { createClient } from 'npm:@supabase/supabase-js@2';

export const SCOPES = {
  gmail: 'https://www.googleapis.com/auth/gmail.send',
  calendar: 'https://www.googleapis.com/auth/calendar.events',
};

export class NotConnected extends Error {
  constructor(public missing: keyof typeof SCOPES) {
    super('not_connected');
  }
}

/** A fresh access token that carries `need`, or throws NotConnected so the app asks for permission. */
export async function googleAccess(userId: string, need: keyof typeof SCOPES): Promise<string> {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tok } = await admin.from('google_tokens').select('refresh_token').eq('user_id', userId).maybeSingle();
  if (!tok) throw new NotConnected(need);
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
    // Revoked or expired: forget it so the app asks again.
    if (t.error === 'invalid_grant') await admin.from('google_tokens').delete().eq('user_id', userId);
    if (t.error === 'invalid_client') throw new Error('Google client ID or secret on the server is wrong');
    throw new NotConnected(need);
  }
  if (typeof t.scope === 'string' && !t.scope.split(' ').includes(SCOPES[need])) throw new NotConnected(need);
  return t.access_token;
}
