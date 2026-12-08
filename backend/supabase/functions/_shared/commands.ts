/**
 * Spoken privacy commands, found in a transcript without any AI call (fast and predictable).
 *
 *   "Ezo, forget that" / "Ezo, delete this"            -> forget this recording
 *   "Ezo, forget the last 10 minutes" / "last hour"    -> forget everything in that window
 *   Roman Urdu: "Ezo, yeh bhool jao" / "Ezo, isay delete karo" / "Ezo, pichle 10 minute bhool jao"
 *
 * Speech-to-text spells a new word like "Ezo" many ways, so the wake word accepts the common
 * mis-hearings. The command must come right after the wake word (within a few words), so a
 * sentence that merely mentions forgetting is not acted on.
 */
export type ForgetCommand = { scope: 'this' } | { scope: 'window'; minutes: number };

const WAKE = String.raw`(?:hey\s+|ok(?:ay)?\s+)?(?:ezo|e-zo|ezoh|eezo|izo|izzo|ijo|ijjo|ejo|eejo|eso|esso|azo|ezio|weare)\b[,.!]?`;
const FORGET = String.raw`(?:forget|delete|erase|remove|bhool\s+ja(?:o|ao|en|ein)?|bhul\s+ja(?:o|ao)?|mita\s+do|delete\s+kar(?:o|do|dein|en)?|hata\s+do)`;
const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, das: 10, pandrah: 15, bees: 20, tees: 30,
};
const MAX_MINUTES = 24 * 60;

function toMinutes(n: string | undefined, unit: string): number {
  const count = !n ? 1 : /^\d+$/.test(n) ? Number(n) : NUM_WORDS[n.toLowerCase()] ?? NaN;
  const per = /^(h|hour|hours|ghant|ghanta|ghante)/i.test(unit) ? 60 : 1;
  return count * per;
}

export function findForgetCommand(transcript: string): ForgetCommand | null {
  const t = transcript.toLowerCase().replace(/[“”"]/g, ' ').replace(/\s+/g, ' ');
  // A wake word, then within ~6 words a forget verb, all in one sentence-ish span.
  const re = new RegExp(`${WAKE}([^.?!]{0,60}?)${FORGET}([^.?!]{0,40})`, 'g');
  for (const m of t.matchAll(re)) {
    if (/(?:^|\s)(don'?t|do not|not|never|mat|na|nahi|nahin)\s*$/.test(m[1].trim())) continue; // "don't forget it"
    const around = `${m[1]} ${m[2]}`;
    const win = around.match(
      /(?:last|past|pichl[eya]|pichhl[eya])\s+(\d+|[a-z]+)?\s*(minutes?|mins?|hours?|hrs?|ghant[ae]?|minat|mint)/,
    );
    if (win) {
      const minutes = toMinutes(win[1], win[2]);
      if (Number.isFinite(minutes) && minutes > 0) return { scope: 'window', minutes: Math.min(minutes, MAX_MINUTES) };
    }
    if (/\b(that|this|it|yeh|ye|isay|isey|is ko|usay|us ko|wo|woh)\b/.test(around) || around.trim() === '') {
      return { scope: 'this' };
    }
  }
  return null;
}
