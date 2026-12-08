// Supabase Edge Function: delete-account
// POST with the user's auth header. Deletes the caller's account and everything in it:
// audio files and the voice sample in storage, then the auth user, which removes every row
// (profiles, segments, memories, digests, chats, chat_messages all cascade from auth.users).
// This can't be undone; the app asks twice before calling it.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json } from '../_shared/ai.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: u, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !u.user) return json({ error: 'Unauthorized' }, 401);
    const id = u.user.id;

    // Storage first: files aren't removed by the cascade. Page through the user's folder.
    for (;;) {
      const { data: files, error } = await admin.storage.from('audio').list(id, { limit: 1000 });
      if (error) throw new Error(`Listing audio failed: ${error.message}`);
      if (!files?.length) break;
      const { error: rmErr } = await admin.storage.from('audio').remove(files.map((f) => `${id}/${f.name}`));
      if (rmErr) throw new Error(`Deleting audio failed: ${rmErr.message}`);
      if (files.length < 1000) break;
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(id);
    if (delErr) throw new Error(`Deleting account failed: ${delErr.message}`);
    console.log('account deleted', id);
    return json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('delete-account', message);
    return json({ error: message }, 500);
  }
});
