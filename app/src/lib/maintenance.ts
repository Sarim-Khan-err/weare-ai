import { supabase } from '@/lib/supabase';

/**
 * Fill in search vectors that were skipped while the AI provider was busy, so Ask can find
 * every moment by meaning. Runs quietly in the background; a few batches per app start.
 */
export async function backfillSearchVectors(maxBatches = 5) {
  for (let i = 0; i < maxBatches; i++) {
    const { data, error } = await supabase.functions.invoke('backfill-embeddings', { body: {} });
    if (error || data?.error || !data?.remaining) return;
  }
}
