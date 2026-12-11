import { fetch as streamingFetch } from 'expo/fetch';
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
export type ChatTurn = { role: 'user' | 'assistant'; content: string; sources?: Source[]; streaming?: boolean };
export type ChatSummary = { id: string; title: string; updated_at: string };

type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; answer: string; sources: Source[]; chat_id: string; actions?: { id: string }[]; tasks_added?: number }
  | { type: 'error'; message: string };

/**
 * Ask Dot a question about your own memories, streaming the answer as it is written.
 * `onText` gets the answer-so-far after each chunk. The server saves both turns:
 * pass `chatId` to continue a chat, or null to start a new one (its id is returned).
 *
 * Uses expo/fetch because React Native's built-in fetch cannot read a streamed body.
 */
export async function askMemory(
  question: string,
  chatId: string | null,
  onText: (answerSoFar: string) => void,
): Promise<{ answer: string; sources: Source[]; chatId: string; drafted: string[]; tasksAdded: number }> {
  const { data: auth } = await supabase.auth.getSession();
  const token = auth.session?.access_token;
  if (!token) throw new Error('Please sign in again.');

  const res = await streamingFetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
    },
    body: JSON.stringify({ question, chat_id: chatId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  });
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => '');
    let message = `Request failed (${res.status})`;
    try {
      message = JSON.parse(body).error ?? message;
    } catch {}
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let soFar = '';
  const handle = (line: string) => {
    if (!line.trim()) return null;
    const event = JSON.parse(line) as StreamEvent;
    if (event.type === 'delta') {
      soFar += event.text;
      onText(soFar);
    } else if (event.type === 'error') {
      throw new Error(event.message);
    } else if (event.type === 'done') {
      return { answer: event.answer, sources: event.sources ?? [], chatId: event.chat_id, drafted: (event.actions ?? []).map((a) => a.id), tasksAdded: event.tasks_added ?? 0 };
    }
    return null;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const result = handle(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      if (result) return result;
    }
  }
  const result = handle(buffer);
  if (result) return result;
  throw new Error('The answer was cut off. Please try again.');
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
