// Pure helpers for proposed actions (no app imports, so tests can load them directly).
export type ActionKind = 'email' | 'message' | 'calendar' | 'task' | 'computer' | 'other';
export type ActionDraft = {
  to?: string[]; subject?: string; body?: string; when?: string | null; minutes?: number; where?: string; steps?: string[];
};
export type ProposedAction = {
  id: string;
  kind: ActionKind;
  title: string;
  said: string;
  draft: ActionDraft;
  status: 'proposed' | 'approved' | 'done' | 'dismissed';
  result?: string | null;
  created_at: string;
};

const LAPTOP = new Set(['computer', 'other']);

/** Where a request stands on the card: waiting for a tap, with the laptop, or finished there. */
export function stage(a: Pick<ProposedAction, 'kind' | 'status'>): 'decide' | 'working' | 'finished' | 'failed' {
  if (a.status === 'proposed') return 'decide';
  if (a.status === 'approved') return 'working';
  return LAPTOP.has(a.kind) && a.status === 'dismissed' ? 'failed' : 'finished';
}

/**
 * What approving does on the phone. Email and messages open the phone's own composer, filled in,
 * so the owner still presses Send; calendar opens the new-event screen. Computer and other requests
 * are handed to the owner's agents (they pick up approved actions through the MCP server).
 */
export type PhoneStep =
  | { type: 'url'; url: string }
  | { type: 'share'; text: string }
  | { type: 'calendar'; title: string; when: string; notes: string }
  | { type: 'agent' }
  | { type: 'none' };

export function phoneStep(a: Pick<ProposedAction, 'kind' | 'title' | 'draft'>): PhoneStep {
  const d = a.draft ?? {};
  const emails = (d.to ?? []).map((t) => t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0]).filter(Boolean) as string[];
  switch (a.kind) {
    case 'email': {
      const q = new URLSearchParams();
      if (d.subject) q.set('subject', d.subject);
      if (d.body) q.set('body', d.body);
      const query = q.toString().replace(/\+/g, '%20');
      return { type: 'url', url: `mailto:${emails.map(encodeURIComponent).join(',')}${query ? `?${query}` : ''}` };
    }
    case 'message':
      return d.body ? { type: 'share', text: d.body } : { type: 'none' };
    case 'calendar':
      return d.when ? { type: 'calendar', title: a.title, when: d.when, notes: d.where ? `At ${d.where}` : 'Added from Dot' } : { type: 'none' };
    case 'computer':
    case 'other':
      return { type: 'agent' };
    default:
      return { type: 'none' };
  }
}

/** One line under the title, so the owner sees what they're approving. */
export function preview(a: Pick<ProposedAction, 'kind' | 'draft'>): string {
  const d = a.draft ?? {};
  if ((a.kind === 'email' || a.kind === 'message') && d.body) return d.body;
  if (a.kind === 'calendar' && d.when) return new Date(d.when).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + (d.where ? ` · ${d.where}` : '');
  if (d.steps?.length) return d.steps.join(' → ');
  return '';
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

/**
 * Who an email goes to, as an editable line for the card. Addresses Dot heard stay; names are swapped
 * for an address the owner used for that name before ("Sara" → sara@x.com). Unknown names stay as words
 * so the owner sees who still needs an address.
 */
export function recipientLine(
  a: Pick<ProposedAction, 'title' | 'said' | 'draft'>,
  contacts: Record<string, string>,
  ownEmail?: string | null,
): string {
  const self = (t: string) => /^(me|myself|yourself|owner)$/i.test(t.trim());
  let to = a.draft?.to ?? [];
  // "Email me …": the draft names no one, so it goes to the owner.
  if (!to.length && ownEmail && /\b(me|myself|yourself)\b/i.test(`${a.said} ${a.title}`)) to = [ownEmail];
  return to
    .map((t) => (self(t) && ownEmail ? ownEmail : t.match(EMAIL)?.[0] ?? contacts[t.trim().toLowerCase()] ?? t.trim()))
    .filter(Boolean)
    .join(', ');
}

/** Split the To line into addresses, and say whether every part was an address. */
export function parseRecipients(line: string): { emails: string[]; complete: boolean } {
  const parts = line.split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean);
  const emails = parts.filter((p) => new RegExp(`^${EMAIL.source}$`).test(p));
  return { emails, complete: parts.length > 0 && emails.length === parts.length };
}

/** Name → address pairs to remember, when the draft named people and the owner filled in as many addresses. */
export function learnedContacts(draft: ActionDraft | undefined, emails: string[]): { name: string; email: string }[] {
  const names = (draft?.to ?? []).filter((t) => !EMAIL.test(t)).map((t) => t.trim()).filter(Boolean);
  if (!names.length || names.length !== emails.length) return [];
  return names.map((name, i) => ({ name: name.toLowerCase(), email: emails[i].toLowerCase() }));
}
