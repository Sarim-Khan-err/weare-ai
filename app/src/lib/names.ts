/** Name matching shared by the Today screen. Mirrors the server's merge in process-segment. */

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** "Shahzad" ~ "Shehzad": same letters, or one edit apart for names of 5+ letters. */
export function sameName(a: string, b: string): boolean {
  const x = key(a);
  const y = key(b);
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 5 || Math.abs(x.length - y.length) > 1) return false;
  return editDistance(x, y) <= 1;
}

/** Collapse people that are the same person, joining what each said. First spelling wins. */
export function mergePeople<T extends { title: string; details: string | null }>(people: T[]): T[] {
  const out: T[] = [];
  for (const p of people) {
    const twin = out.find((x) => sameName(x.title, p.title));
    if (!twin) out.push({ ...p });
    else if (p.details && !twin.details?.includes(p.details)) {
      twin.details = twin.details ? `${twin.details}; ${p.details}` : p.details;
    }
  }
  return out;
}
