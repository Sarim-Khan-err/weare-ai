import { useEffect, useState } from 'react';

/** mm:ss since `since`, ticking every second; '' when null. */
export function useElapsed(since: Date | null) {
  // The clock lives in state (updated by the interval) so rendering stays pure.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return '';
  // `now` can be up to a second older than `since` right after starting.
  const s = Math.max(0, Math.floor((now - since.getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
