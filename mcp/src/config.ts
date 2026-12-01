import { homedir } from 'node:os';
import { join } from 'node:path';

// Public values (the same ones the app ships with). Override with env vars for another project.
export const SUPABASE_URL = process.env.WEARE_SUPABASE_URL ?? 'https://shplbytbkrfrxamzydqa.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.WEARE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_bHHWH5hbdZwTXo0GAaVLbw_6UNr9lrW';

/** Where the signed-in session is kept: a private file in the user's home folder. */
export const SESSION_DIR = process.env.WEARE_HOME ?? join(homedir(), '.weare');
export const SESSION_FILE = join(SESSION_DIR, 'session.json');

/** Local port for the one-time browser sign-in redirect (must be allowed in Supabase Auth). */
export const LOGIN_PORT = Number(process.env.WEARE_LOGIN_PORT ?? 53682);
export const LOGIN_REDIRECT = `http://localhost:${LOGIN_PORT}/callback`;
