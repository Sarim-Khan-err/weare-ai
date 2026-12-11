import { AUDIO_FORMAT } from '@/lib/segments';
import { supabase } from '@/lib/supabase';

/**
 * A short sample of the owner's own voice. The server plays it to the listening model before each
 * recording, so the owner's lines are labelled "Me" instead of "Speaker 1".
 * Stored at {user_id}/voice.{ext} in the private audio bucket (the existing "own audio" policy).
 */
export const SAMPLE_SECONDS = 12;
export const READ_ALOUD =
  'Hi, this is my voice for Dot. Main aaj kal bohat meetings karta hoon, aur Dot mere tasks yaad rakhta hai. One, two, three, four, five.';

async function path() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not signed in');
  return { dir: data.user.id, file: `voice.${AUDIO_FORMAT.ext}` };
}

export async function hasVoiceSample(): Promise<boolean> {
  const { dir, file } = await path();
  const { data } = await supabase.storage.from('audio').list(dir, { search: 'voice.' });
  return !!data?.some((f) => f.name === file);
}

export async function saveVoiceSample(uri: string): Promise<void> {
  const { dir, file } = await path();
  const body = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage
    .from('audio')
    .upload(`${dir}/${file}`, body, { contentType: AUDIO_FORMAT.type, upsert: true });
  if (error) throw error;
}

export async function removeVoiceSample(): Promise<void> {
  const { dir } = await path();
  const { error } = await supabase.storage.from('audio').remove([`${dir}/voice.m4a`, `${dir}/voice.webm`]);
  if (error) throw error;
}
