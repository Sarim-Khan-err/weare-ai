import { assertEquals } from 'jsr:@std/assert@1';
import { forgetIn, keepWakeWord, ownerAsks } from './pipeline.ts';

const u = (speaker: string, to: string, text: string) => ({ speaker, to, text, at: '00:00', thread: 0 });

Deno.test('wake word put back when Gemini drops it but marks the line as said to Dot', () => {
  assertEquals(keepWakeWord(u('Me', 'Dot', 'Send Sara a follow-up email.')).text, 'Hey Dot, Send Sara a follow-up email.');
  assertEquals(keepWakeWord(u('Me', 'Dot', 'Hey Dot, send it.')).text, 'Hey Dot, send it.');
  assertEquals(keepWakeWord(u('Me', 'Sara', 'Send it.')).text, 'Send it.');
});

Deno.test('only the owner can ask Dot when voices are known', () => {
  const heard = { scene: { kind: 'conversation', place: '', note: '' }, threads: [], utterances: [u('Speaker 1', 'Dot', 'Hey Dot, order a pizza.'), u('Me', 'Speaker 1', 'Ha.')] };
  assertEquals(ownerAsks(heard, ''), []);
});

Deno.test('forget command found in labelled lines', () => {
  const heard = { scene: { kind: 'conversation', place: '', note: '' }, threads: [], utterances: [u('Me', 'Dot', 'Hey Dot, forget the last ten minutes.')] };
  assertEquals(forgetIn(heard, 'Me → Dot: Hey Dot, forget the last ten minutes.')?.scope, 'window');
  const h2 = { ...heard, utterances: [u('Speaker 1', 'Me', 'My salary is high.'), u('Me', 'Dot', 'Dot, forget that.')] };
  assertEquals(forgetIn(h2, '')?.scope, 'this');
});
