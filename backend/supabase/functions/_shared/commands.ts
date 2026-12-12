/**
 * Spoken privacy commands, found in a transcript without any AI call (fast and predictable).
 *
 *   "Dot, forget that" / "Dot, delete this"            -> forget this recording
 *   "Dot, forget the last 10 minutes" / "last hour"    -> forget everything in that window
 *   Roman Urdu: "Dot, yeh bhool jao" / "Dot, isay delete karo" / "Dot, pichle 10 minute bhool jao"
 *
 * Anyone nearby can also opt out, without the wake word: "please don't record me", "stop recording",
 * "record mat karo", "recording band karo". The people around the owner never agreed to be recorded,
 * so asking is enough: that whole recording is erased, the same as "Dot, forget that".
 *
 * The wake word is strict (see WAKE): start of a sentence, "hey Dot" or "Dot,". The command must come right after the wake word (within a few words), so a
 * sentence that merely mentions forgetting is not acted on.
 */
export type ForgetCommand = { scope: 'this' } | { scope: 'window'; minutes: number };

// "Dot" is also an everyday word ("dot com", "polka dot"), so the wake word only counts at the start of a
// sentence and either after "hey/ok/hi" or followed by a comma: "Hey Dot, …", "Okay Dot …", "Dot, …".
// Common mis-hearings of "Dot" are accepted; "that"/"what" are not, they are far too common.
const DOT = String.raw`(?:dot|dott|dut|dutt|daat|doht|dawt)`;
// Requests need the full wake phrase ("Hey Dot"); a bare "Dot," is too easy to mishear or to say in passing.
const WAKE = String.raw`(?:^|(?<=[.?!]\s*))(?:hey|hi|ok(?:ay)?)[,!]?\s+${DOT}\b[,.!]?`;
// Forgetting is safe to over-trigger, so "Dot, forget that" and "Dot forget that" count too.
const WAKE_FORGET = String.raw`(?:^|(?<=[.?!:]\s*))(?:(?:hey|hi|ok(?:ay)?)[,!]?\s+)?${DOT}\b[,.!]?`;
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

// Asking not to be recorded. First person or an order, so "I don't record lectures" doesn't count.
const OPT_OUT = [
  /\b(?:please\s+)?(?:don'?t|do not|dont)\s+record\s+(?:me|us|this|that|it|our|my)\b/,
  /\b(?:please\s+)?stop\s+recording\b(?!\s+(?:the|a|your)\s+(?:lecture|class|video|song|podcast|show))/,
  /\bare you recording\b[^.?!]{0,30}[.?!]?\s*(?:please\s+)?(?:delete|stop|turn (?:it|that) off)\b/,
  /\brecord\s+(?:mat|na|nah|nahi)\s+(?:karo|kro|karein|karen|kijiye|kariye|kar)\b/,
  /\brecording\s+(?:band|off|bund)\s+(?:karo|kro|kar do|kardo|karein|karen|kijiye|kar dein)\b/,
];

export function findOptOut(transcript: string): boolean {
  const t = transcript.toLowerCase().replace(/[“”"’]/g, (c) => (c === '’' ? "'" : ' ')).replace(/\s+/g, ' ');
  return OPT_OUT.some((re) => re.test(t));
}

export function findForgetCommand(transcript: string): ForgetCommand | null {
  const t = transcript.toLowerCase().replace(/[“”"]/g, ' ').replace(/\s+/g, ' ');
  // A wake word, then within ~6 words a forget verb, all in one sentence-ish span.
  const re = new RegExp(`${WAKE_FORGET}([^.?!]{0,60}?)${FORGET}([^.?!]{0,40})`, 'g');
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
  return findOptOut(transcript) ? { scope: 'this' } : null;
}

/**
 * Requests to Dot ("Hey Dot, email the founders I met today"), found without an AI call.
 * Returns each request's words after the wake word, up to the end of its sentence. Forget commands
 * and very short fragments are skipped. The caller turns these into proposed actions that the owner
 * approves on the phone; nothing is done from here.
 */
export function findAsks(transcript: string): string[] {
  const t = transcript.replace(/[“”"]/g, ' ').replace(/\s+/g, ' ');
  const re = new RegExp(`${WAKE}\\s*([^.?!]{6,200})`, 'gi');
  const out: string[] = [];
  for (const m of t.matchAll(re)) {
    const ask = m[1].trim().replace(/^(?:please|can you|could you|would you|will you)\s+/i, '').trim();
    if (ask.split(/\s+/).length < 3) continue;
    if (new RegExp(`^(?:[^.?!]{0,60}?)${FORGET}`, 'i').test(ask)) continue;
    if (!out.some((x) => x.toLowerCase() === ask.toLowerCase())) out.push(ask);
  }
  return out.slice(0, 5);
}

/**
 * A typed message in Ask that asks Dot to do something ("email Sara the deck", "set a meeting with Ali
 * Friday 3pm", "remind me to call mum at 6") rather than ask about memories. Questions never count.
 */
export function wantsAction(text: string): boolean {
  const t = text.trim().replace(/^(hey|hi|ok)?[,!]?\s*dot[,!:]?\s*/i, '').replace(/^(please|pls|can you|could you)\s+/i, '');
  if (/\?\s*$/.test(t) && !/^(can|could|would) you\b/i.test(text.trim())) return false;
  return /^(email|e-mail|mail|send|message|text|whatsapp|reply|draft|write to|schedule|set (up )?(a )?(meeting|call|reminder)|book|invite|add .*\b(calendar|meeting|event)\b|put .*\bcalendar\b|remind me|on my laptop|open|find (me )?(a |the )?(flight|hotel|restaurant))\b/i
    .test(t);
}

/** "Remind me to call mum at 6": a task for the owner, not something to send. */
export function isReminder(text: string): boolean {
  return /\bremind me\b/i.test(text);
}
