import { RecordingPresets, type RecordingOptions } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import type { CaptureMode } from '@/lib/capture-mode';
import { supabase } from '@/lib/supabase';

/** Web records WebM in the browser; native presets record AAC in an .m4a container. */
export const AUDIO_FORMAT = Platform.OS === 'web'
  ? { ext: 'webm', type: 'audio/webm' }
  : { ext: 'm4a', type: 'audio/mp4' };

/**
 * Recording settings tuned for speech: mono at 64 kbps (about 0.5 MB a minute). Plenty for
 * transcription, and small enough to upload quickly on mobile data.
 */
export const SPEECH_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64_000,
};

/**
 * Upload one recording to the private `audio` bucket and create its segments row.
 * Path is `{user_id}/{segment_id}.{ext}`, which the storage policy requires.
 * The row is created first so a failed upload leaves a visible 'failed' row, not orphan audio.
 */
export async function uploadSegment(uri: string, startedAt: Date, endedAt: Date, mode: CaptureMode) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Not signed in.');

  const id = randomUUID();
  const path = `${userId}/${id}.${AUDIO_FORMAT.ext}`;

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

  const body = await (await fetch(uri)).arrayBuffer();
  const { error: uploadError } = await supabase.storage
    .from('audio')
    .upload(path, body, { contentType: AUDIO_FORMAT.type, upsert: false });

  if (uploadError) {
    await supabase.from('segments').update({ status: 'failed', audio_path: null }).eq('id', id);
    throw uploadError;
  }
  return id;
}

/**
 * Ask the server to transcribe + understand a segment. Fire-and-forget from the UI:
 * the function records 'failed' on the row itself, and Today shows the status.
 */
export async function processSegment(id: string) {
  const { error } = await supabase.functions.invoke('process-segment', { body: { segment_id: id } });
  if (error) throw error;
}
