import { assertEquals } from 'jsr:@std/assert';
import { asOwner } from './ai.ts';

Deno.test('the voice that matches the sample becomes Me on every line', () => {
  const u = (speaker: string, to: string, text: string) => ({ speaker, to, text, at: '', thread: 0 });
  const heard = { scene: { kind: 'meeting', place: '', note: '' }, threads: [], utterances: [
    u('Speaker 1', 'Speaker 2', "I'll send you the deck"), u('Speaker 2', 'Speaker 1', "I'll send the contract"), u('Speaker 1', 'Dot', 'Hey Dot, email Sara'),
  ] };
  const out = asOwner(heard, 'Speaker 1');
  assertEquals(out.utterances.map((x) => [x.speaker, x.to]), [['Me', 'Speaker 2'], ['Speaker 2', 'Me'], ['Me', 'Dot']]);
  assertEquals(asOwner(heard, ''), heard);
  assertEquals(asOwner(heard, 'Speaker 9'), heard);
  // The model wrote "Me" itself but named another voice (or none): nobody is the owner.
  const selfMe = { ...heard, utterances: [u('Me', 'Sarah', 'Great'), u('Sarah', 'Me', 'Thanks')] };
  assertEquals(asOwner(selfMe, '').utterances.map((x) => [x.speaker, x.to]), [['Someone', 'Sarah'], ['Sarah', 'Someone']]);
  assertEquals(asOwner(selfMe, 'Me'), selfMe);
});
