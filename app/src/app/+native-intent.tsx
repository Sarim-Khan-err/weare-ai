import { requestListenToggle } from '@/lib/listen-intent';

/** Incoming links: the Quick Settings tile's toggle opens Capture and flips always-on listening. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes('toggle-listening')) {
      requestListenToggle();
      return '/';
    }
  } catch {
    // never crash on an odd link
  }
  return path;
}
