// Supabase Edge Function: transcribe
// POST multipart/form-data { file } with the user's auth header -> { text }.
// For spoken questions in Ask. Audio is passed straight to Whisper and never stored.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, json, transcribe } from '../_shared/ai.ts';

const MAX_BYTES = 10 * 1024 * 1024; // a spoken question is seconds long; reject anything huge

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { data, error } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (error || !data.user) return json({ error: 'Unauthorized' }, 401);

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return json({ error: 'No audio' }, 400);
    if (file.size === 0) return json({ text: '' });
    if (file.size > MAX_BYTES) return json({ error: 'Recording too long' }, 413);

    const text = await transcribe(file, file.name || 'question.m4a');
    return json({ text: text.trim() });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('transcribe', message);
    return json({ error: message }, 500);
  }
});
