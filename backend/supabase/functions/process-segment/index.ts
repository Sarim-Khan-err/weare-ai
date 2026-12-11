// Supabase Edge Function: process-segment
// POST { segment_id } with the user's auth header.
// audio -> Gemini listens (speakers, who to, setting, separate conversations); Whisper if Gemini fails
// -> extraction + embeddings -> rows -> delete audio.
//
// Secrets and model overrides: see ../_shared/ai.ts.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { topPeople } from '../_shared/vocab.ts';
import { draftActions, forgetIn, hear, ownerAsks, tooShort, understand, type Item } from '../_shared/pipeline.ts';
import { sameTask, vector } from '../_shared/dedupe.ts';
import { learnFacts, ownerLines } from '../_shared/facts.ts';
import { cors, embed, json, voiceSample, type Heard, type VoiceSample } from '../_shared/ai.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let segmentId: string | undefined;
  let tzOffsetMin = 300; // phone's minutes east of UTC; older apps don't send it (most users are in Pakistan)

  try {
    // 1. Who is calling? Only the owner may process their segment.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: 'Unauthorized' }, 401);
    const userId = userData.user.id;

    const body = await req.json();
    segmentId = body.segment_id;
    if (Number.isInteger(body.tz_offset_min) && Math.abs(body.tz_offset_min) <= 14 * 60) tzOffsetMin = body.tz_offset_min;
    const { data: seg, error: segErr } = await admin
      .from('segments')
      .select('id, user_id, audio_path, started_at, ended_at, status, transcript, speaker_labels, scene, threads')
      .eq('id', segmentId)
      .single();
    if (segErr || !seg || seg.user_id !== userId) return json({ error: 'Segment not found' }, 404);
    // Need audio to transcribe, or a saved transcript to re-understand (audio is deleted after success).
    if (!seg.audio_path && !seg.transcript) return json({ error: 'Nothing to process' }, 409);

    // Atomic claim: only one run may process a segment. A parallel retry (auto + manual tap)
    // finds the status already changed and backs off instead of inserting duplicates.
    const { data: claimed } = await admin
      .from('segments')
      .update({ status: 'transcribing' })
      .eq('id', seg.id)
      .in('status', ['uploaded', 'failed'])
      .select('id');
    if (!claimed?.length) {
      segmentId = undefined; // not ours: don't mark it failed in the catch below
      return json({ error: 'Already processing' }, 409);
    }

    // 2. Listen (reuse earlier results when retrying a failed run).
    let transcript: string = seg.transcript ?? '';
    let heard: Heard | null = seg.speaker_labels
      ? { utterances: seg.speaker_labels, scene: seg.scene ?? { kind: 'other', place: '', note: '' }, threads: seg.threads ?? [] }
      : null;
    if (!transcript) {
      const { data: audio, error: dlErr } = await admin.storage.from('audio').download(seg.audio_path!);
      if (dlErr || !audio) throw new Error(`Download failed: ${dlErr?.message}`);
      const name = seg.audio_path!.split('/').pop()!;
      const vocab = await loadVocab(admin, seg.user_id);
      const voice = await loadVoice(admin, seg.user_id);
      ({ heard, transcript } = await hear(audio, name, vocab, voice, seg.id));
    }

    // Silence or noise: Whisper often returns a stray word or two ("Okay.", "Thank you.")
    // for near-silent audio. Under 3 words there is nothing worth remembering.
    if (tooShort(transcript)) {
      if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
      await admin.from('segments').update({ status: 'extracted', transcript: '', audio_path: null }).eq('id', seg.id);
      return json({ ok: true, empty: true });
    }

    // Spoken privacy command ("Dot, forget that" / "forget the last 10 minutes"): delete instead
    // of remembering. Nothing from this recording is kept, including the command itself.
    const command = forgetIn(heard, transcript);
    if (command) {
      const forgot = await forgetFor(admin, userId, seg, command);
      return json({ ok: true, forgot });
    }

    await admin
      .from('segments')
      .update({
        status: 'transcribed', transcript,
        speaker_labels: heard?.utterances ?? null, scene: heard?.scene ?? null, threads: heard?.threads ?? null,
      })
      .eq('id', seg.id);

    // 3. Understand.
    const extracted = await understand(transcript, seg.started_at, heard, tzOffsetMin, seg.id);

    // Embeddings power search (week 3). If the provider is busy, save the memory anyway
    // with null vectors; they can be backfilled later.
    let segEmbedding: number[] | null = null;
    let itemEmbeddings: (number[] | null)[] = [];
    try {
      [segEmbedding, ...itemEmbeddings] = await embed([
        transcript,
        ...extracted.items.map((i) => `${i.title}. ${i.details ?? ''}`),
      ]);
    } catch (e) {
      console.warn('embeddings skipped', seg.id, e instanceof Error ? e.message : e);
    }

    // Replace, never append: a retried segment must not keep items from an earlier partial run.
    await admin.from('memories').delete().eq('segment_id', seg.id);
    await admin.from('facts').delete().eq('segment_id', seg.id);
    // A task already open (said earlier, or heard slightly differently) is not saved twice.
    const fresh = await dropRepeatTasks(admin, userId, extracted.items, itemEmbeddings);
    if (fresh.length) {
      const { error: memErr } = await admin.from('memories').insert(
        fresh.map(({ item, embedding }) => ({
          user_id: userId,
          segment_id: seg.id,
          kind: item.kind,
          title: item.title,
          details: item.details ?? null,
          due_at: item.due_at ?? null,
          owed: item.owed ?? null,
          who: item.who ?? null,
          embedding,
        })),
      );
      if (memErr) throw new Error(`Saving memories failed: ${memErr.message}`);
    }

    // Facts the owner said about themself ("I'm vegetarian"), shown on the phone to keep or remove.
    // Best effort: never holds up saving the moment.
    try {
      const lines = ownerLines(heard);
      if (lines.length) {
        const { data: known } = await admin.from('facts').select('text').eq('user_id', userId).limit(200);
        const facts = await learnFacts(lines, (known ?? []).map((k: { text: string }) => k.text));
        if (facts.length) await admin.from('facts').insert(facts.map((text) => ({ user_id: userId, text, segment_id: seg.id })));
      }
    } catch (e) {
      console.warn('facts skipped', e instanceof Error ? e.message : e);
    }

    // Requests to Dot ("Hey Dot, email the founders I met today") become proposed actions,
    // approved on the phone. Only the owner's own words count; TV and other people can't trigger one.
    let proposed: string[] = [];
    const asks = ownerAsks(heard, transcript);
    await admin.from('actions').delete().eq('segment_id', seg.id).eq('status', 'proposed');
    if (asks.length) {
      try {
        const dayStart = new Date(Date.parse(seg.started_at) - 18 * 3600_000).toISOString();
        const { data: people } = await admin.from('memories').select('title, details').eq('user_id', userId)
          .eq('kind', 'person').gte('created_at', dayStart).limit(30);
        const drafts = await draftActions(people ?? [], asks, transcript, seg.started_at, tzOffsetMin);
        if (drafts.length) {
          const { error: actErr } = await admin.from('actions').insert(
            drafts.map((d) => ({ user_id: userId, segment_id: seg.id, kind: d.kind, title: d.title, said: d.said, draft: d.draft })),
          );
          if (actErr) console.warn('saving actions failed', seg.id, actErr.message);
          else proposed = drafts.map((d) => d.title);
        }
      } catch (e) {
        console.warn('drafting actions failed', seg.id, e instanceof Error ? e.message : e);
      }
    }

    // 4. Keep text, delete audio.
    if (seg.audio_path) await admin.storage.from('audio').remove([seg.audio_path]);
    await admin
      .from('segments')
      .update({
        status: 'extracted', embedding: segEmbedding, audio_path: null, summary: extracted.summary,
        threads: heard?.threads.length
          ? heard.threads.map((t) => ({ ...t, summary: t.main ? extracted.summary : extracted.side.find((x) => x.id === t.id)?.summary ?? '' }))
          : null,
      })
      .eq('id', seg.id);

    return json({ ok: true, items: extracted.items.length, actions: proposed });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('process-segment', segmentId, message);
    if (segmentId) await admin.from('segments').update({ status: 'failed' }).eq('id', segmentId);
    return json({ error: message }, 500);
  }
});

/**
 * Delete the recording that held the command and, for "the last N minutes", every moment of the
 * user's that started in the N minutes before the command ended. Memories, audio and the day
 * summaries that could mention them go too (summaries are re-written when the day is opened).
 */
async function forgetFor(
  // deno-lint-ignore no-explicit-any
  admin: any,
  userId: string,
  seg: { id: string; audio_path: string | null; started_at: string; ended_at: string },
  command: ReturnType<typeof forgetIn> & object,
): Promise<number> {
  let targets: { id: string; audio_path: string | null; started_at: string }[] = [seg];
  if (command.scope === 'window') {
    const since = new Date(new Date(seg.ended_at).getTime() - command.minutes * 60_000).toISOString();
    const { data, error } = await admin
      .from('segments')
      .select('id, audio_path, started_at')
      .eq('user_id', userId)
      .gte('started_at', since)
      .lte('started_at', seg.ended_at);
    if (error) throw new Error(`Finding moments to forget failed: ${error.message}`);
    targets = [seg, ...(data ?? []).filter((x: { id: string }) => x.id !== seg.id)];
  }
  const ids = targets.map((t) => t.id);
  const audio = targets.flatMap((t) => (t.audio_path ? [t.audio_path] : []));
  // The server doesn't know the phone's time zone, so drop the summary of the UTC day and both
  // neighbours; past days rewrite their summary automatically next time they're opened.
  const days = new Set<string>();
  for (const t of targets) {
    for (const d of [-1, 0, 1]) days.add(new Date(Date.parse(t.started_at) + d * 86_400_000).toISOString().slice(0, 10));
  }
  const mem = await admin.from('memories').delete().eq('user_id', userId).in('segment_id', ids);
  if (mem.error) throw new Error(mem.error.message);
  // Forgotten means forgotten: facts learned from these moments go too.
  await admin.from('facts').delete().eq('user_id', userId).in('segment_id', ids);
  if (audio.length) await admin.storage.from('audio').remove(audio);
  const del = await admin.from('segments').delete().eq('user_id', userId).in('id', ids);
  if (del.error) throw new Error(del.error.message);
  await admin.from('digests').delete().eq('user_id', userId).in('day', [...days]);
  console.log('forgot by voice', ids.length, command);
  return ids.length;
}

/** The owner's voice sample from Settings, if they recorded one ({user}/voice.m4a or .webm). */
// deno-lint-ignore no-explicit-any
async function loadVoice(admin: any, userId: string): Promise<VoiceSample | null> {
  for (const file of ['voice.m4a', 'voice.webm']) {
    try {
      const { data } = await admin.storage.from('audio').download(`${userId}/${file}`);
      if (data && data.size > 0) return await voiceSample(data, file);
    } catch {
      // no sample: speakers are labelled as before
    }
  }
  return null;
}

/**
 * Keep only items that are not repeats of the owner's open tasks from the last two weeks. A repeat that
 * now has a due date gives it to the open task.
 */
async function dropRepeatTasks(
  // deno-lint-ignore no-explicit-any
  admin: any, userId: string, items: Item[], embeddings: (number[] | null)[],
): Promise<{ item: Item; embedding: number[] | null }[]> {
  const all = items.map((item, i) => ({ item, embedding: embeddings[i] ?? null }));
  if (!items.some((i) => i.kind === 'task')) return all;
  let open: { id: string; title: string; due_at: string | null; embedding: unknown }[] = [];
  try {
    const { data } = await admin.from('memories').select('id, title, due_at, embedding').eq('user_id', userId)
      .eq('kind', 'task').eq('done', false).gte('created_at', new Date(Date.now() - 14 * 86_400_000).toISOString()).limit(200);
    open = data ?? [];
  } catch (e) {
    console.warn('repeat check skipped', e instanceof Error ? e.message : e);
    return all;
  }
  const kept: typeof all = [];
  for (const x of all) {
    const twin = x.item.kind === 'task' &&
      open.find((o) => sameTask({ ...x.item, embedding: x.embedding }, { ...o, embedding: vector(o.embedding) }));
    if (!twin) {
      kept.push(x);
      continue;
    }
    console.log('repeat task skipped', JSON.stringify({ new: x.item.title, open: twin.title }));
    if (x.item.due_at && !twin.due_at) await admin.from('memories').update({ due_at: x.item.due_at }).eq('id', twin.id);
  }
  return kept;
}

/** The people this owner has been heard talking about most, so their names are spelled right. */
// deno-lint-ignore no-explicit-any
async function loadVocab(admin: any, userId: string): Promise<string[]> {
  try {
    const { data } = await admin.from('memories').select('title').eq('user_id', userId).eq('kind', 'person')
      .order('created_at', { ascending: false }).limit(300);
    return topPeople((data ?? []).map((p: { title: string }) => p.title));
  } catch (e) {
    console.warn('vocab load failed', e instanceof Error ? e.message : e);
    return []; // never block listening on this
  }
}

