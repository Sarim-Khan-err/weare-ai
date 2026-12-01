import { useEffect, useState } from 'react';

/** mm:ss since `since`, ticking every second; '' when null. */
export function useElapsed(since: Date | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return '';
  const s = Math.floor((Date.now() - since.getTime()) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
