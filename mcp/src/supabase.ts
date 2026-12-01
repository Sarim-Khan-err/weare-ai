import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { createClient, type SupportedStorage } from '@supabase/supabase-js';

import { SESSION_DIR, SESSION_FILE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config.ts';

/** supabase-js session storage backed by a JSON file only the user can read. */
const fileStorage: SupportedStorage = {
  getItem(key) {
    if (!existsSync(SESSION_FILE)) return null;
    try {
      return (JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as Record<string, string>)[key] ?? null;
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    mkdirSync(SESSION_DIR, { recursive: true });
    let all: Record<string, string> = {};
    try {
      all = existsSync(SESSION_FILE) ? JSON.parse(readFileSync(SESSION_FILE, 'utf8')) : {};
    } catch {}
    all[key] = value;
    writeFileSync(SESSION_FILE, JSON.stringify(all), { mode: 0o600 });
    try {
      chmodSync(SESSION_FILE, 0o600); // no-op on Windows; the home folder is already per-user there
    } catch {}
  },
  removeItem(key) {
    if (!existsSync(SESSION_FILE)) return;
    try {
      const all = JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as Record<string, string>;
      delete all[key];
      writeFileSync(SESSION_FILE, JSON.stringify(all), { mode: 0o600 });
    } catch {}
  },
};

/** A client acting as the signed-in user: row-level security limits it to their own memories. */
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: fileStorage,
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

/** The current user's access token, refreshing it if needed; null when signed out. */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
