// Supabase Edge Function: backfill-embeddings
// POST {} with the user's auth header. Fills in missing search vectors for the caller's
// moments and memories (left empty when Gemini was busy during processing), a small batch
// per call. The app calls it in the background on start; returns { segments, memories, remaining }.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, embed, json } from '../_shared/ai.ts';

const BATCH = 20;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    // Acting as the user: RLS limits reads and updates to their own rows.
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await db.auth.getUser(authHeader.replace('Bearer ', ''));
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);

    const [{ data: segs, error: segErr }, { data: mems, error: memErr }] = await Promise.all([
      db.from('segments').select('id, transcript').eq('status', 'extracted').is('embedding', null)
        .not('transcript', 'is', null).neq('transcript', '').limit(BATCH),
      db.from('memories').select('id, title, details').is('embedding', null).limit(BATCH),
    ]);
    if (segErr) throw new Error(segErr.message);
    if (memErr) throw new Error(memErr.message);

    const segRows = segs ?? [];
    const memRows = mems ?? [];
    const texts = [
      ...segRows.map((s) => s.transcript as string),
      ...memRows.map((m) => `${m.title}. ${m.details ?? ''}`),
    ];
    if (!texts.length) return json({ segments: 0, memories: 0, remaining: false });

    const vectors = await embed(texts); // patient mode: this runs in the background
    if (vectors.length !== texts.length) throw new Error('Embedding count mismatch');

    const updates = [
      ...segRows.map((s, i) => db.from('segments').update({ embedding: vectors[i] }).eq('id', s.id)),
      ...memRows.map((m, i) => db.from('memories').update({ embedding: vectors[segRows.length + i] }).eq('id', m.id)),
    ];
    const results = await Promise.all(updates);
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(failed.error.message);

    return json({
      segments: segRows.length,
      memories: memRows.length,
      remaining: segRows.length === BATCH || memRows.length === BATCH,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('backfill-embeddings', message);
    return json({ error: message }, 500);
  }
});
