import { Platform } from 'react-native';

import { AUDIO_FORMAT } from '@/lib/segments';
import { supabase } from '@/lib/supabase';

/** Turn a spoken question (local recording uri) into text. The audio is not stored anywhere. */
export async function transcribeQuestion(uri: string): Promise<string> {
  const form = new FormData();
  const name = `question.${AUDIO_FORMAT.ext}`;
  if (Platform.OS === 'web') {
    form.append('file', await (await fetch(uri)).blob(), name);
  } else {
    // React Native's FormData reads the file from disk given { uri, name, type }.
    form.append('file', { uri, name, type: AUDIO_FORMAT.type } as unknown as Blob);
  }
  const { data, error } = await supabase.functions.invoke('transcribe', { body: form });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return String(data?.text ?? '');
}

export type Source = { ref: string; segment_id: string; happened_at: string; summary: string | null };
export type ChatTurn = { role: 'user' | 'assistant'; content: string; sources?: Source[] };

/** Ask Weare a question about your own memories. `history` keeps follow-ups in context. */
export async function askMemory(question: string, history: ChatTurn[]): Promise<{ answer: string; sources: Source[] }> {
  const { data, error } = await supabase.functions.invoke('ask', {
    body: {
      question,
      history: history.map(({ role, content }) => ({ role, content })),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return { answer: data.answer, sources: data.sources ?? [] };
}
