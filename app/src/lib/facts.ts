import { supabase } from '@/lib/supabase';

export type Fact = { id: string; text: string; status: 'new' | 'kept'; created_at: string };

export async function loadFacts(onlyNew = false): Promise<Fact[]> {
  let q = supabase.from('facts').select('id, text, status, created_at').order('created_at', { ascending: false }).limit(200);
  if (onlyNew) q = q.eq('status', 'new');
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Fact[];
}

export async function keepFact(id: string) {
  const { error } = await supabase.from('facts').update({ status: 'kept' }).eq('id', id);
  if (error) throw error;
}

export async function removeFact(id: string) {
  const { error } = await supabase.from('facts').delete().eq('id', id);
  if (error) throw error;
}
