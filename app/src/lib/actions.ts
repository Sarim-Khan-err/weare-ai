import { supabase } from '@/lib/supabase';
import type { ProposedAction } from '@/lib/action-steps';

export * from '@/lib/action-steps';

/** Requests Ezo heard ("Hey Ezo, …") that wait for the owner's tap, newest first. */
export async function loadProposed(): Promise<ProposedAction[]> {
  const { data, error } = await supabase
    .from('actions')
    .select('id, kind, title, said, draft, status, created_at')
    .eq('status', 'proposed')
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) throw error;
  return (data ?? []) as ProposedAction[];
}

export async function decide(id: string, status: 'approved' | 'done' | 'dismissed') {
  const { error } = await supabase.from('actions').update({ status, decided_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}
