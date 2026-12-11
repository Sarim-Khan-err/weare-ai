// Supabase Edge Function: eval (test harness only)
// POST multipart { audio, owner? (voice sample), started_at?, tz_offset_min?, people? (JSON) }
// with header x-eval-token. Runs the exact pipeline the phone uses and returns what it understood.
// Saves nothing: no rows, no storage. Used by evals/run.ts to score scenes against known answers.

import { draftActions, forgetIn, hear, ownerAsks, tooShort, understand } from '../_shared/pipeline.ts';
import { cors, json, voiceSample } from '../_shared/ai.ts';
import { learnFacts, ownerLines } from '../_shared/facts.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const token = Deno.env.get('EVAL_TOKEN');
  if (!token || req.headers.get('x-eval-token') !== token) return json({ error: 'Unauthorized' }, 401);

  const t0 = Date.now();
  try {
    const form = await req.formData();
    const audio = form.get('audio');
    if (!(audio instanceof File)) return json({ error: 'audio file required' }, 400);
    const owner = form.get('owner');
    const startedAt = String(form.get('started_at') ?? new Date().toISOString());
    const tz = Number(form.get('tz_offset_min') ?? 300);
    const people = JSON.parse(String(form.get('people') ?? '[]'));
    const vocab = JSON.parse(String(form.get('vocab') ?? '[]'));

    const voice = owner instanceof File ? await voiceSample(owner, owner.name) : null;
    const { heard, transcript, focus } = await hear(audio, audio.name, vocab, voice, 'eval');
    const timing: Record<string, number> = { listen_ms: Date.now() - t0 };
    if (tooShort(transcript)) return json({ empty: true, transcript, heard, focus, timing });
    const forget = forgetIn(heard, transcript);
    if (forget) return json({ forget, transcript, heard, focus, timing });

    const t1 = Date.now();
    const extracted = await understand(transcript, startedAt, heard, tz, 'eval');
    timing.understand_ms = Date.now() - t1;
    const asks = ownerAsks(heard, transcript);
    const t2 = Date.now();
    const actions = asks.length ? await draftActions(people, asks, transcript, startedAt, tz) : [];
    timing.actions_ms = Date.now() - t2;
    const facts = await learnFacts(ownerLines(heard), []).catch(() => []);
    timing.total_ms = Date.now() - t0;
    return json({ transcript, heard, focus, extracted, asks, actions, facts, timing, used_whisper: heard === null });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
