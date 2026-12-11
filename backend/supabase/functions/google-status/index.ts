// Which Google permissions Dot has for the signed-in user: { gmail, calendar }, both false when not connected.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';
import { googleAccess, NotConnected } from '../_shared/google.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const authHeader = req.headers.get('Authorization') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: u, error } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
  if (error || !u.user) return json({ error: 'Unauthorized' }, 401);
  const has = async (need: 'gmail' | 'calendar') => {
    try {
      await googleAccess(u.user.id, need);
      return true;
    } catch (e) {
      if (e instanceof NotConnected) return false;
      throw e;
    }
  };
  try {
    const [gmail, calendar] = await Promise.all([has('gmail'), has('calendar')]);
    return json({ gmail, calendar });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
