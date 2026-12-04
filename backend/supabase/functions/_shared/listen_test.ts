import { assertEquals } from 'jsr:@std/assert@1';

import { cleanHeard, scriptOf } from './ai.ts';

Deno.test('the busiest thread is the main one, side talk stays apart', () => {
  const h = cleanHeard({
    scene: { kind: 'lecture', place: 'classroom', note: '' },
    threads: [{ id: 0, title: 'Whispering', main: false }, { id: 1, title: 'Recursion lecture', main: false }],
    utterances: [
      { at: '00:01', speaker: 'Teacher', to: 'everyone', thread: 1, text: 'Recursion calls itself.' },
      { at: '00:05', speaker: 'Speaker 2', to: 'Ali', thread: 0, text: 'Canteen chalein?' },
      { at: '00:09', speaker: 'Teacher', to: 'everyone', thread: 1, text: 'Quiz on Friday.' },
    ],
  });
  assertEquals(h.threads.find((t) => t.main)?.title, 'Recursion lecture');
  assertEquals(h.threads.filter((t) => !t.main).length, 1);
});

Deno.test('drops Urdu-script lines and unknown scenes; builds a readable script', () => {
  const h = cleanHeard({
    scene: { kind: 'party', place: '', note: '' },
    threads: [],
    utterances: [
      { at: '0:01', speaker: 'Teacher', to: 'everyone', thread: 0, text: 'Open chapter 3.' },
      { at: '0:02', speaker: 'Speaker 2', to: 'unknown', thread: 0, text: 'کیا حال ہے' },
    ],
  });
  assertEquals(h.scene.kind, 'other');
  assertEquals(h.utterances.length, 1);
  assertEquals(scriptOf(h.utterances), 'Teacher → everyone: Open chapter 3.');
});
