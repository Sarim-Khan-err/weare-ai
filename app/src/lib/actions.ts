import { supabase } from '@/lib/supabase';
import type { ProposedAction } from '@/lib/action-steps';

export * from '@/lib/action-steps';

/**
 * Requests for the card, newest first: waiting for the owner's tap, being done on their laptop, and laptop
 * results from the last two days they haven't tapped OK on.
 */
export async function loadProposed(): Promise<ProposedAction[]> {
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('actions')
    .select('id, kind, title, said, draft, status, result, created_at')
    .or(`status.in.(proposed,approved),and(kind.in.(computer,other),status.in.(done,dismissed),seen_at.is.null,decided_at.gte.${since})`)
    .order('created_at', { ascending: false })
    .limit(12);
  if (error) throw error;
  return (data ?? []) as ProposedAction[];
}

/** The owner read a laptop result. */
export async function markSeen(id: string) {
  await supabase.from('actions').update({ seen_at: new Date().toISOString() }).eq('id', id);
}

/** Hand a failed laptop request back to the helper. */
export async function retry(id: string) {
  const { error } = await supabase.from('actions').update({ status: 'approved', result: null, decided_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function decide(id: string, status: 'approved' | 'done' | 'dismissed') {
  const { error } = await supabase.from('actions').update({ status, decided_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** Addresses the owner used before, by lower-case name. */
export async function loadContacts(): Promise<Record<string, string>> {
  const { data } = await supabase.from('contacts').select('name, email');
  return Object.fromEntries((data ?? []).map((c) => [c.name, c.email]));
}

export async function rememberContacts(userId: string, pairs: { name: string; email: string }[]) {
  if (!pairs.length) return;
  await supabase.from('contacts').upsert(
    pairs.map((p) => ({ user_id: userId, ...p, updated_at: new Date().toISOString() })),
    { onConflict: 'user_id,name' },
  );
}

/** Send from the owner's Gmail. 'not_connected' means Gmail permission is missing or was revoked. */
export async function sendEmail(actionId: string, to: string[], body?: string): Promise<'sent' | 'not_connected'> {
  return callGoogle('send-email', { action_id: actionId, to, ...(body !== undefined ? { body } : {}) }, 'sent');
}

/** Add to the owner's Google Calendar, inviting guests. */
export async function addEvent(actionId: string, guests: string[]): Promise<'added' | 'not_connected'> {
  return callGoogle('add-event', { action_id: actionId, guests }, 'added');
}

const FRIENDLY: Record<string, string> = {
  need_address: 'Add an email address first.',
  need_time: 'Dot did not hear a time for this.',
  'Already handled': 'This was already done.',
};

async function callGoogle<T extends string>(fn: string, payload: object, okKey: T): Promise<T | 'not_connected'> {
  const { data, error } = await supabase.functions.invoke(fn, { body: payload });
  if (!error && data?.[okKey]) return okKey;
  // Errors from the function arrive as a Response on error.context.
  const ctx = (error as { context?: Response } | null)?.context;
  const body: { error?: string } | null = ctx?.json ? await ctx.json().catch(() => null) : data;
  if (body?.error === 'not_connected') return 'not_connected';
  const code = body?.error ?? error?.message ?? 'Could not do that';
  throw new Error(FRIENDLY[code] ?? code);
}
