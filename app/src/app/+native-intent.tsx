import { requestListenToggle } from '@/lib/listen-intent';
import { supabase } from '@/lib/supabase';

/**
 * Incoming links.
 * - The Quick Settings tile's toggle opens Capture and flips always-on listening.
 * - Google sign-in (or Connect Gmail) returning to the app, when the in-app browser was closed
 *   meanwhile (e.g. the mail app opened first): finish the sign-in here and open Today.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes('toggle-listening')) {
      requestListenToggle();
      return '/';
    }
    if (path.includes('auth-callback')) {
      const code = path.match(/[?&]code=([^&#]+)/)?.[1];
      // Already finished by the sign-in screen? Then this second exchange just fails quietly.
      if (code) supabase.auth.exchangeCodeForSession(decodeURIComponent(code)).catch(() => {});
      return '/today';
    }
  } catch {
    // never crash on an odd link
  }
  return path;
}
