import { RecordingPresets, type RecordingOptions } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import type { CaptureMode } from '@/lib/capture-mode';
import { notifyActions } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';

/** Web records WebM in the browser; native presets record AAC in an .m4a container. */
export const AUDIO_FORMAT = Platform.OS === 'web'
  ? { ext: 'webm', type: 'audio/webm' }
  : { ext: 'm4a', type: 'audio/mp4' };

/**
 * Recording settings tuned for speech: mono AAC at 16 kHz and 24 kbps, about 0.18 MB a minute
 * (a third of the old 64 kbps / 44.1 kHz). Speech models listen at 16 kHz anyway (Whisper resamples
 * to 16 kHz; Gemini downsamples audio to 16 kbps), so nothing they use is lost, and a full day of
 * talk costs far less mobile data.
 */
export const SPEECH_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  sampleRate: 16_000,
  bitRate: 24_000,
};

/**
 * Upload one recording to the private `audio` bucket and create its segments row.
 * Path is `{user_id}/{segment_id}.{ext}`, which the storage policy requires.
 *
 * Safe to retry with the same `id` (the offline outbox does): the row is created once, and if a
 * previous attempt already got the audio processed, nothing is uploaded again. If the upload
 * fails the row is removed, so the caller (which still has the file) can simply try again later.
 */
export async function uploadSegment(
  uri: string,
  startedAt: Date,
  endedAt: Date,
  mode: CaptureMode,
  id: string = randomUUID(),
) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Not signed in.');

  const path = `${userId}/${id}.${AUDIO_FORMAT.ext}`;

  const existing = await supabase.from('segments').select('status').eq('id', id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data && existing.data.status !== 'uploaded' && existing.data.status !== 'failed') {
    return id; // already being processed or done by an earlier attempt
  }
  if (!existing.data) {
    const { error: rowError } = await supabase.from('segments').insert({
      id,
      user_id: userId,
      started_at: startedAt.toISOString(),
      ended_at: endedAt.toISOString(),
      capture_mode: mode,
      status: 'uploaded',
      audio_path: path,
    });
    if (rowError) throw rowError;
  }

  const body = await (await fetch(uri)).arrayBuffer();
  const { error: uploadError } = await supabase.storage
    .from('audio')
    .upload(path, body, { contentType: AUDIO_FORMAT.type, upsert: true });

  if (uploadError) {
    await supabase.from('segments').delete().eq('id', id);
    throw uploadError;
  }
  if (existing.data?.status === 'failed') {
    await supabase.from('segments').update({ status: 'uploaded', audio_path: path }).eq('id', id);
  }
  return id;
}

/**
 * Ask the server to transcribe + understand a segment. Fire-and-forget from the UI:
 * the function records 'failed' on the row itself, and Today shows the status.
 */
export async function processSegment(id: string) {
  const { data, error } = await supabase.functions.invoke('process-segment', {
    // The phone's time zone, so "by Friday" becomes the right date.
    body: { segment_id: id, tz_offset_min: -new Date().getTimezoneOffset() },
  });
  if (error) throw error;
  // "Hey Ezo, …" requests: tell the owner there's something to approve.
  const proposed: unknown = data?.actions;
  if (Array.isArray(proposed) && proposed.length) {
    notifyActions(proposed.map(String)).catch(() => {});
  }
}
