// The understanding half of process-segment, with no database: listen -> focus -> extract -> filter -> asks.
// process-segment saves what this returns; the eval function scores it against known answers.

import { calendarContext, fixWeekday, offsetLabel } from './calendar.ts';
import { findAsks, findForgetCommand } from './commands.ts';
import { focusHeard } from './focus.ts';
import { keepGrounded } from './grounding.ts';
import { generate, listen, scriptOf, transcribe, type Heard, type Utterance, type VoiceSample } from './ai.ts';

export type Item = { kind: 'task' | 'idea' | 'person' | 'topic' | 'event' | 'decision'; title: string; details?: string; due_at?: string | null; said?: string; owed?: 'me' | 'them' | 'unknown' | null; who?: string | null };
export type Extracted = { summary: string; side: { id: number; summary: string }[]; items: Item[] };

/** Listen to audio and keep only the owner's own conversations (no TV, no strangers when a voice sample exists). */
export async function hear(
  audio: Blob, name: string, vocab: string[], voice: VoiceSample | null, tag = '',
): Promise<{ heard: Heard | null; transcript: string; focus?: { media: number; strangers: number } }> {
  try {
    let heard = await listen(audio, name, vocab, voice);
    const focus = focusHeard(heard, voice !== null);
    if (focus.droppedMedia || focus.droppedStrangers) console.log('focus', tag, { media: focus.droppedMedia, strangers: focus.droppedStrangers });
    const used = new Set(focus.utterances.map((u) => u.thread));
    let threads = heard.threads.filter((t) => used.has(t.id));
    // If the main conversation was strangers, the owner's own side conversation becomes the main one.
    if (threads.length && !threads.some((t) => t.main)) threads = threads.map((t, i) => ({ ...t, main: i === 0 }));
    heard = { ...heard, utterances: focus.utterances.map(keepWakeWord), threads };
    return { heard, transcript: scriptOf(heard.utterances), focus: { media: focus.droppedMedia, strangers: focus.droppedStrangers } };
  } catch (e) {
    // Gemini busy or over its free limit: plain text without speakers is better than nothing.
    console.warn('listen failed, using whisper', tag, e instanceof Error ? e.message : e);
    return { heard: null, transcript: await transcribe(audio, name, vocab) };
  }
}

/**
 * Gemini sometimes drops "Hey Dot" and keeps only the request, marking it as said to Dot. Put the wake word
 * back so requests and "forget that" are still recognised.
 */
export function keepWakeWord(u: Utterance): Utterance {
  if (!/^dot$/i.test(u.to.trim()) || /\b(?:dot|dott|dut)\b/i.test(u.text)) return u;
  return { ...u, text: `Hey Dot, ${u.text}` };
}

/** Under 3 words there is nothing worth remembering (Whisper says "Okay." to silence). */
export const tooShort = (transcript: string) => transcript.trim().split(/\s+/).filter(Boolean).length < 3;

/**
 * A spoken "Dot, forget that" in the recording. Checked on the spoken words, not the labelled script
 * ("Me → Dot: ..."), where the wake word would never be at the start of a sentence.
 */
export function forgetIn(heard: Heard | null, transcript: string) {
  return findForgetCommand(heard ? heard.utterances.map((u) => u.text).join('. ') : transcript);
}

/** Tasks, people, decisions... from a transcript, with every filter applied and who-owes-it resolved. */
export async function understand(transcript: string, startedAt: string, heard: Heard | null, tzOffsetMin: number, tag = ''): Promise<Extracted> {
  const extracted = await extract(transcript, startedAt, heard, tzOffsetMin);
  for (const item of extracted.items) {
    item.due_at = fixWeekday(item.title, item.details ?? '', item.due_at ?? null, startedAt, tzOffsetMin);
  }
  // TV, videos or music playing in the background: remember that it happened, but its words aren't
  // the owner's tasks or people (unless the owner is talking with someone during it).
  if (mediaOnly(heard)) extracted.items = extracted.items.filter((i) => i.kind === 'topic');
  // Dot is the assistant, not a person, and requests to it become actions, not tasks.
  extracted.items = extracted.items.filter((i) => !(i.kind === 'person' && /^dot$/i.test(i.title.trim())) && !/^dot$/i.test((i.who ?? '').trim()));
  // Drop anything the transcript doesn't back up (made-up tasks, people never named, past due dates).
  const before = extracted.items.length;
  extracted.items = keepGrounded(extracted.items, transcript, startedAt);
  if (extracted.items.length < before) console.log('dropped ungrounded items', tag, before - extracted.items.length);
  for (const item of extracted.items) {
    item.owed = item.kind === 'task' ? ownerOf(item.owed, heard) : null;
    item.who = item.kind === 'task' && item.who?.trim() ? item.who.trim() : null;
  }
  return extracted;
}

const mediaOnly = (heard: Heard | null) =>
  heard?.scene.kind === 'media' && !heard.utterances.some((u) => /^me$/i.test(u.speaker) || /^me$/i.test(u.to));

/**
 * "Hey Dot, ..." requests in the owner's own words. With a voice sample the owner's lines are "Me", and
 * only those count. Without one we can't tell voices apart, so the whole (already TV-free) transcript is used.
 */
export function ownerAsks(heard: Heard | null, transcript: string): string[] {
  if (mediaOnly(heard)) return [];
  const meLines = heard?.utterances.filter((u) => /^me$/i.test(u.speaker)) ?? [];
  const words = meLines.length ? meLines.map((u) => u.text).join('. ') : heard ? heard.utterances.map((u) => u.text).join('. ') : transcript;
  return findAsks(words);
}

async function extract(transcript: string, startedAt: string, heard: Heard | null, tzOffsetMin: number): Promise<Extracted> {
  const side = heard?.threads.filter((t) => !t.main) ?? [];
  const main = heard?.threads.find((t) => t.main);
  const context = heard
    ? `Setting: ${heard.scene.kind}${heard.scene.place ? ` in a ${heard.scene.place}` : ''}${heard.scene.note ? ` (${heard.scene.note})` : ''}.
Each line is "Speaker → who it was said to: words". Lines are grouped into conversations:
- main (thread ${main?.id ?? 0}): ${main?.title ?? 'Main'}
${side.map((t) => `- side (thread ${t.id}): ${t.title}`).join('\n')}
The transcript below lists lines in order with [thread N] tags.`
    : 'Speakers were not separated in this transcript. Do not guess who said what.';
  const tagged = heard
    ? heard.utterances.map((u) => `[thread ${u.thread}] ${u.speaker}${u.to !== 'unknown' ? ` → ${u.to}` : ''}: ${u.text}`).join('\n')
    : transcript;

  const prompt = `You are the memory of the phone's owner. The recording started at ${startedAt}.
${calendarContext(startedAt, tzOffsetMin)}
${context}
Speech may mix Urdu and English. Write everything in clear English.
"Dot" is the owner's AI assistant, not a person: never list Dot as a person, and requests said to Dot
("Hey Dot, email Sara") are handled elsewhere, so never turn them into tasks or ideas.
Lines labelled "Me" were spoken by the owner. Write their own promises as their tasks ("Call Bilal"), what others
asked of them as tasks too, and never list "Me" as a person.
In a class or meeting the owner attends, work given to everyone ("your assignment is due Monday", "everyone send
your slides") is also the owner's task (owed "me"); tests and exams are events.
Return:
- summary: the MAIN conversation only, 1-2 short sentences (max 35 words), as the owner would journal it. Plain,
  specific, no filler. Name who said what when known ("The teacher explained recursion; the quiz is on Friday.").
  Never mix side talk into this summary.
- side: for each side conversation, {id, summary} with one sentence (max 20 words) of what was said and by whom.
- items: only what is worth remembering later, from any conversation. Usually 2-6, never more than 8.
  task: something someone promised or needs to do. Title starts with a verb ("Send Ali the deck").
        owed: "me" if the owner promised it or was asked to do it; "them" if someone else promised it to the
        owner ("Sara will send the contract" → title "Send the contract", owed "them", who "Sara").
        who: the other person involved, by name or role, or null.
  decision: something the people talking agreed or settled ("Launch moves to March"). Only clear decisions,
            not opinions. Title is the decision, under 10 words.
  event: a meeting, deadline, exam or plan with a time.
  idea: a new idea or suggestion. Title is the idea itself, under 8 words.
  person: each NAMED person ONCE (Shahzad/Shehzad = one). title = their name or role ("Teacher"); never
          "Speaker 1". details = what THEY said or asked for, under 12 words.
  topic: at most ONE, 1-3 words: the subject of the main conversation.
Rules:
- Each idea/task appears once. details under 15 words, or omit. Do not restate the title.
- For tasks and events with a known day or time, set due_at from the calendar above; otherwise null.
  Keep the day words that were said for that item in its details ("by Friday", "tomorrow at 10").
- said: for every item, copy the exact words from the transcript it comes from (max 12 words, as written,
  in the transcript's own language). Items you can't point to in the transcript must not be returned.
- Return an empty items list if nothing is worth remembering. Never invent anything.

Transcript:
"""${tagged}"""`;

  const text = await generate({ prompt, system: EXTRACT_SHAPE, schema: EXTRACT_SCHEMA });
  return normalize(JSON.parse(text));
}

const EXTRACT_SHAPE =
  'Reply with JSON only, shaped exactly as {"summary": string, "side": [{"id": number, "summary": string}], "items": [{"kind": "task"|"idea"|"person"|"topic"|"event"|"decision", "title": string, "details": string, "due_at": string|null, "said": string, "owed": "me"|"them"|null, "who": string|null}]}.';

const EXTRACT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    side: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, summary: { type: 'STRING' } }, required: ['id', 'summary'] },
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['task', 'idea', 'person', 'topic', 'event', 'decision'] },
          owed: { type: 'STRING', enum: ['me', 'them'], nullable: true },
          who: { type: 'STRING', nullable: true },
          title: { type: 'STRING' },
          details: { type: 'STRING' },
          due_at: { type: 'STRING', nullable: true },
          said: { type: 'STRING' },
        },
        required: ['kind', 'title', 'said'],
      },
    },
  },
  required: ['summary', 'items'],
};

const KINDS = new Set(['task', 'idea', 'person', 'topic', 'event', 'decision']);

function normalize(parsed: Partial<Extracted>): Extracted {
  const clean = (Array.isArray(parsed.items) ? parsed.items : [])
    .filter((i) => i && KINDS.has(i.kind) && typeof i.title === 'string' && i.title.trim())
    .map((i) => ({ ...i, title: i.title.trim(), due_at: i.due_at && !isNaN(Date.parse(i.due_at)) ? i.due_at : null }));

  // Merge repeats the model still produces: same person under spelling variants, same idea twice.
  const items: Item[] = [];
  for (const item of clean) {
    const twin = items.find((x) =>
      x.kind === item.kind && (item.kind === 'person' ? sameName(x.title, item.title) : key(x.title) === key(item.title)),
    );
    if (!twin) items.push(item);
    else if (item.details && !twin.details?.includes(item.details)) {
      twin.details = twin.details ? `${twin.details}; ${item.details}` : item.details;
    }
  }
  const side = (Array.isArray(parsed.side) ? parsed.side : [])
    .filter((x) => x && Number.isInteger(x.id) && typeof x.summary === 'string' && x.summary.trim())
    .map((x) => ({ id: x.id, summary: x.summary.trim() }));
  return { summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '', side, items };
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Shahzad" ~ "Shehzad" ~ "shahzad." : same letters, or one edit apart for names of 5+ letters. */
function sameName(a: string, b: string): boolean {
  const x = key(a), y = key(b);
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 5 || Math.abs(x.length - y.length) > 1) return false;
  return editDistance(x, y) <= 1;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}


/**
 * Who owes a task. When voices were separated but none is the owner's ("Me"), there is no voice sample,
 * so "I'll call him" could be anyone: mark it unknown rather than guess it's the owner's.
 */
export function ownerOf(owed: string | null | undefined, heard: Heard | null): 'me' | 'them' | 'unknown' | null {
  if (owed !== 'me' && owed !== 'them') return null;
  // Whisper fallback: no speakers at all, so "I'll call him" may not be the owner's promise.
  if (!heard) return owed === 'me' ? 'unknown' : owed;
  const speakers = new Set(heard?.utterances.map((u) => u.speaker) ?? []);
  const hasMe = heard?.utterances.some((u) => /^me$/i.test(u.speaker)) ?? false;
  if (heard && speakers.size >= 2 && !hasMe) return 'unknown';
  return owed;
}

export type Draft = { kind: string; title: string; said: string; draft: Record<string, unknown> };
const ACTION_KINDS = new Set(['email', 'message', 'calendar', 'task', 'computer', 'other']);

/**
 * Turn the owner's spoken requests into drafts they can approve. Uses today's people (with what was
 * said about them) so "email the founders I met today" can name them. Never sends anything itself.
 */
export async function draftActions(
  people: { title: string; details: string | null }[], asks: string[], transcript: string, startedAt: string,
  tzOffsetMin = 300,
): Promise<Draft[]> {
  const met = people.map((p) => `- ${p.title}${p.details ? `: ${p.details}` : ''}`).join('\n');

  const prompt = `The owner asked their assistant Dot to do things. Draft each request so the owner can approve it with one tap.
Recording started at ${startedAt}.
${calendarContext(startedAt, tzOffsetMin)}
People the owner met or talked about in the last day:
${met || '(none recorded)'}

Requests (owner's exact words):
${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}

Conversation around them:
"""${transcript.slice(0, 6000)}"""

For each request return:
- kind: email | message | calendar | task | computer (something to do on their laptop or a website, for their
  coding agent) | other.
- title: one short line for the approval card ("Email Sara and Omar a follow-up").
- said: the request, copied from the list above.
- to: names (and emails if they were said) of who it goes to, or [].
- subject, body: for email/message, ALWAYS filled: a short, warm, specific draft in the owner's voice, using
  what was said. A note to self ("email me a reminder to …") is a short, clear reminder of that thing.
  Never invent facts, prices or promises. Sign off with no name.
- when: for calendar items, the start as ISO 8601 with the owner's UTC offset (${offsetLabel(tzOffsetMin)}),
  e.g. "2026-12-11T15:00:00${offsetLabel(tzOffsetMin)}", if a day or time was said, else null. A day with no time: 10:00.
  minutes: how long, if said, else 30 (60 for a meeting with others). where: place or "Google Meet" if said.
- steps: for computer/other, 1-4 plain steps the agent should take.
Skip a request only if it is not something to do. Never invent recipients who were not mentioned.`;

  const text = await generate({
    prompt,
    system: 'Reply with JSON only: {"actions": [{"kind": string, "title": string, "said": string, "to": [string], "subject": string, "body": string, "when": string|null, "minutes": number, "where": string, "steps": [string]}]}.',
    schema: {
      type: 'OBJECT',
      properties: {
        actions: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              kind: { type: 'STRING', enum: [...ACTION_KINDS] }, title: { type: 'STRING' }, said: { type: 'STRING' },
              to: { type: 'ARRAY', items: { type: 'STRING' } }, subject: { type: 'STRING' }, body: { type: 'STRING' },
              when: { type: 'STRING', nullable: true }, minutes: { type: 'NUMBER' }, where: { type: 'STRING' }, steps: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['kind', 'title', 'said'],
          },
        },
      },
      required: ['actions'],
    },
  });
  const parsed = JSON.parse(text) as { actions?: Record<string, unknown>[] };
  // Some models leave the message empty; write it separately rather than show a blank draft.
  for (const a of parsed.actions ?? []) {
    if ((a.kind === 'email' || a.kind === 'message') && !String(a.body ?? '').trim()) {
      try {
        a.body = (await generate({
          prompt: `Write the ${a.kind} for this request, in the owner's voice, 1-4 short sentences. If it is to themself, no greeting. No sign-off name, no placeholders.
Request: "${a.said ?? asks[0]}"
Title: ${a.title}
Context: ${transcript.slice(-1500)}
Reply with the message text only.`,
          temperature: 0.4,
        })).trim();
      } catch (e) {
        console.warn('body fallback failed', e instanceof Error ? e.message : e);
      }
    }
    if (a.kind === 'email' && !String(a.subject ?? '').trim()) a.subject = String(a.title ?? '');
  }
  return (parsed.actions ?? [])
    .filter((a) => ACTION_KINDS.has(String(a.kind)) && typeof a.title === 'string' && a.title.trim())
    .slice(0, 5)
    .map((a) => ({
      kind: String(a.kind),
      title: String(a.title).trim(),
      said: String(a.said ?? '').trim() || asks[0],
      draft: {
        to: Array.isArray(a.to) ? a.to : [],
        subject: a.subject ?? '', body: a.body ?? '',
        when: a.when && !isNaN(Date.parse(String(a.when))) ? a.when : null,
        minutes: Number(a.minutes) > 0 && Number(a.minutes) <= 12 * 60 ? Math.round(Number(a.minutes)) : 30,
        where: a.where ?? '', steps: Array.isArray(a.steps) ? a.steps : [],
      },
    }));
}
