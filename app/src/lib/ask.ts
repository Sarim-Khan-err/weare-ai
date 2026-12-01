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
export type ChatSummary = { id: string; title: string; updated_at: string };

/**
 * Ask Weare a question about your own memories. The server saves both turns:
 * pass `chatId` to continue a chat, or null to start a new one (its id is returned).
 */
export async function askMemory(
  question: string,
  chatId: string | null,
): Promise<{ answer: string; sources: Source[]; chatId: string }> {
  const { data, error } = await supabase.functions.invoke('ask', {
    body: { question, chat_id: chatId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return { answer: data.answer, sources: data.sources ?? [], chatId: data.chat_id };
}

/** Past chats, most recently used first. */
export async function listChats(): Promise<ChatSummary[]> {
  const { data, error } = await supabase
    .from('chats')
    .select('id, title, updated_at')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

/** All turns of one chat, oldest first. */
export async function loadChat(chatId: string): Promise<ChatTurn[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('role, content, sources')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((m) => ({ role: m.role, content: m.content, sources: m.sources ?? undefined }));
}

/** Delete a chat and its messages (messages cascade). */
export async function deleteChat(chatId: string) {
  const { error } = await supabase.from('chats').delete().eq('id', chatId);
  if (error) throw error;
}
