// Facts the owner says about themself, for Dot's memory of them. Only the owner's own lines are read,
// so nothing a friend, a stranger or the TV says becomes a "fact" about the owner.
import { generate, type Heard } from './ai.ts';
import { textSimilarity } from './dedupe.ts';

/** The owner's own lines ("Me"), or none when voices weren't told apart. */
export function ownerLines(heard: Heard | null): string[] {
  return (heard?.utterances ?? []).filter((u) => /^me$/i.test(u.speaker) && !/^dot$/i.test(u.to)).map((u) => u.text);
}

/** Drop facts Dot already has (same words or nearly), and repeats within the new ones. */
export function newFacts(found: string[], known: string[]): string[] {
  const out: string[] = [];
  for (const f of found.map((x) => x.trim()).filter((x) => x.length >= 6 && x.length <= 160)) {
    if ([...known, ...out].some((k) => textSimilarity(k, f) >= 0.8)) continue;
    out.push(f);
  }
  return out.slice(0, 3);
}

export async function learnFacts(lines: string[], known: string[]): Promise<string[]> {
  const said = lines.join('\n').trim();
  if (said.length < 30) return [];
  const text = await generate({
    temperature: 0.1,
    system: 'Reply with JSON only: {"facts": [string]}.',
    schema: { type: 'OBJECT', properties: { facts: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['facts'] },
    prompt: `These are things the owner said today, in their own words:
"""${said.slice(0, 5000)}"""

Already known about them:
${known.slice(0, 60).map((k) => `- ${k}`).join('\n') || '(nothing yet)'}

List lasting facts about the owner that they stated plainly: preferences (food, habits, tools), people in
their life and who they are ("Hamza is my co-founder"), their work, routines, goals, important dates.
Rules:
- Only what they said about themselves or their life, clearly and as true. Not plans for today, not tasks,
  not jokes, not guesses, not things about other people's lives.
- Short third-person lines: "Is vegetarian", "Co-founder is Hamza", "Goes to the gym at 7am".
- Nothing already known. Nothing sensitive (health conditions, religion, money amounts, passwords, IDs).
- Usually there are none: return {"facts": []} when nothing qualifies.`,
  });
  const facts = (JSON.parse(text) as { facts?: unknown[] }).facts ?? [];
  return newFacts(facts.filter((f): f is string => typeof f === 'string'), known);
}
