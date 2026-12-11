import { assertEquals } from 'jsr:@std/assert';
import { newFacts, ownerLines } from './facts.ts';

Deno.test('facts come only from the owner, not others or Dot requests', () => {
  const heard = { utterances: [
    { speaker: 'Me', to: 'Speaker 1', text: "I'm vegetarian, by the way.", at: '', thread: 0 },
    { speaker: 'Speaker 1', to: 'Me', text: 'I love steak.', at: '', thread: 0 },
    { speaker: 'Me', to: 'Dot', text: 'Hey Dot, email Sara.', at: '', thread: 0 },
  ] } as never;
  assertEquals(ownerLines(heard), ["I'm vegetarian, by the way."]);
  assertEquals(ownerLines(null), []);
});

Deno.test('known facts are not added again', () => {
  assertEquals(newFacts(['Is vegetarian', 'Co-founder is Hamza', 'Co-founder is Hamza.', 'ok'], ['Is a vegetarian']), ['Co-founder is Hamza']);
});
