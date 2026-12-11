import { assertEquals } from 'jsr:@std/assert';
import type { Heard, Utterance } from './ai.ts';
import { focusHeard } from './focus.ts';

const u = (speaker: string, text: string, thread = 0, to = 'unknown'): Utterance => ({ speaker, to, text, at: '00:00', thread });
const heard = (kind: string, utterances: Utterance[]): Heard => ({
  scene: { kind, place: '', note: '' },
  threads: [...new Set(utterances.map((x) => x.thread))].map((id) => ({ id, title: '', main: id === 0 })),
  utterances,
});

Deno.test('TV lines are always dropped', () => {
  const f = focusHeard(heard('conversation', [u('Media (news)', 'Prices rose today'), u('Me', 'Turn that down', 0, 'Sara'), u('Sara', 'Okay', 0, 'Me')]), true);
  assertEquals(f.utterances.map((x) => x.speaker), ['Me', 'Sara']);
  assertEquals(f.droppedMedia, 1);
  assertEquals(focusHeard(heard('other', [u('TV', 'Breaking news')]), false).utterances, []);
});

Deno.test('strangers nearby are dropped when the owner voice is known', () => {
  const f = focusHeard(heard('conversation', [
    u('Me', 'Send me the deck by Friday', 0, 'Ali'), u('Ali', 'Sure', 0, 'Me'),
    u('Speaker 3', 'Did you see the game', 1), u('Speaker 4', 'Yes, great match', 1),
  ]), true);
  assertEquals(f.utterances.map((x) => x.speaker), ['Me', 'Ali']);
  assertEquals(f.droppedStrangers, 2);
});

Deno.test('a cafe where the owner never speaks keeps nothing', () => {
  const f = focusHeard(heard('conversation', [u('Speaker 1', 'I quit my job'), u('Speaker 2', 'No way')]), true);
  assertEquals(f.utterances, []);
});

Deno.test('a lecture the owner only listens to is kept', () => {
  const f = focusHeard(heard('lecture', [u('Teacher', 'Quiz on Friday', 0, 'everyone'), u('Speaker 2', 'lunch after?', 1)]), true);
  assertEquals(f.utterances.map((x) => x.speaker), ['Teacher']);
});

Deno.test('without a voice sample only media is filtered', () => {
  const f = focusHeard(heard('conversation', [u('Speaker 1', 'I quit my job'), u('Speaker 2', 'No way')]), false);
  assertEquals(f.utterances.length, 2);
});
