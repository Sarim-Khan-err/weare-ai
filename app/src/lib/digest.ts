import { dayKey } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

/** The saved end-of-day summary for a local day, or null if none yet. */
export async function loadDigest(day: Date): Promise<string | null> {
  const { data, error } = await supabase.from('digests').select('summary').eq('day', dayKey(day)).maybeSingle();
  if (error) throw error;
  return data?.summary ?? null;
}

/**
 * Write (or rewrite) the summary for a local day. The app sends that day's start/end
 * in the phone's timezone so the server summarises exactly what Today shows.
 * Returns null when the day has nothing to summarise yet.
 */
export async function generateDigest(day: Date): Promise<string | null> {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const { data, error } = await supabase.functions.invoke('digest', {
    body: {
      day: dayKey(day),
      from: from.toISOString(),
      to: to.toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data?.summary ?? null;
}
