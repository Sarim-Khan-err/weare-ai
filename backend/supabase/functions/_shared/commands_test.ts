import { assertEquals } from 'jsr:@std/assert';
import { findAsks, findForgetCommand as f } from './commands.ts';

Deno.test('forget this recording', () => {
  assertEquals(f('blah blah. Dot, forget that.'), { scope: 'this' });
  assertEquals(f('Speaker 2 → Me: Dot forget that.'), { scope: 'this' });
  assertEquals(f('Put a red dot on the map. Example dot com.'), null);
  assertEquals(f('Hey Dot delete this please'), { scope: 'this' });
  assertEquals(f('Hey dott, forget it.'), { scope: 'this' });
});
Deno.test('forget a window', () => {
  assertEquals(f('Dot, forget the last 10 minutes.'), { scope: 'window', minutes: 10 });
  assertEquals(f('okay dot please delete the last two hours'), { scope: 'window', minutes: 120 });
  assertEquals(f('Hey Dot forget the past hour'), { scope: 'window', minutes: 60 });
});
Deno.test('Roman Urdu', () => {
  assertEquals(f('Dot, yeh bhool jao.'), { scope: 'this' });
  assertEquals(f('Hey Dot isay delete karo'), { scope: 'this' });
  assertEquals(f('Hey Dot pichle das minute bhool jao'), { scope: 'window', minutes: 10 });
  assertEquals(f('Dot, pichle 2 ghante mita do'), { scope: 'window', minutes: 120 });
});
Deno.test('no command without the wake word, or when just talking about forgetting', () => {
  assertEquals(f('Please forget that, it was a joke.'), null);
  assertEquals(f('I always forget the last 10 minutes of meetings.'), null);
  assertEquals(f('Dot is a great product. We should not forget to ship the deck to Ahmed by Thursday.'), null);
  assertEquals(f('The Dot launch is next week.'), null);
  assertEquals(f("Dot, don't forget it's Friday."), null);
  assertEquals(f('Hey Dot yeh mat bhool jao'), null);
});
Deno.test('caps very long windows at a day', () => {
  assertEquals(f('Hey Dot forget the last 5000 hours'), { scope: 'window', minutes: 1440 });
});
Deno.test('wake word heard as "dut" / "daat"', () => {
  assertEquals(f('Ye baat private thi. Hey dut, ye bhool jao.'), { scope: 'this' });
  assertEquals(f('Daat, forget that.'), { scope: 'this' });
});

Deno.test('anyone nearby can opt out, no wake word needed', () => {
  for (const said of [
    "Wait, please don't record me.",
    'Do not record this conversation.',
    'Stop recording, yaar.',
    'Are you recording? Please delete it.',
    'Bhai mujhe record mat karo.',
    'Yeh record na karo please.',
    'Recording band karo abhi.',
  ]) assertEquals(f(said), { scope: 'this' }, said);
});

Deno.test('talking about recording is not an opt-out', () => {
  for (const said of [
    "I don't record lectures, I take notes.",
    'Stop recording the lecture at five.',
    'We should record the podcast tomorrow.',
    'Recording studio is booked.',
  ]) assertEquals(f(said), null, said);
});


Deno.test('findAsks: picks up requests after the wake word', () => {
  assertEquals(findAsks('Nice meeting you. Hey Dot, can you send a follow-up email to all the founders I met today? Thanks.'),
    ['send a follow-up email to all the founders I met today']);
  assertEquals(findAsks('Okay Dot book me a hotel in the Bay Area for Friday.'), ['book me a hotel in the Bay Area for Friday']);
});

Deno.test('findAsks: skips forget commands, short fragments and plain mentions', () => {
  assertEquals(findAsks('Dot, forget that.'), []);
  assertEquals(findAsks('Dot, okay.'), []);
  assertEquals(findAsks('I told him about my band. It records everything.'), []);
});

Deno.test('wake word: Dot only counts at the start of a sentence', () => {
  assertEquals(findAsks('Visit our site dot com for details. Polka dot dresses are back, hey.'), []);
  // A bare "Dot," is not the wake phrase: only "Hey Dot" makes a request.
  assertEquals(findAsks('That is it. Dot, book a table for four tonight.'), []);
  assertEquals(findAsks('Dot, put a red dot on the map where the venue is and send it to the group.'), []);
  assertEquals(findAsks('That is it. Hey Dot, book a table for four tonight.'), ['book a table for four tonight']);
  assertEquals(findAsks('I love the dot pattern on this band, it is nice.'), []);
  assertEquals(f('the dot, forget that.'), null);
});

Deno.test('wake word with the comma Whisper adds: "Hey, Dot,"', () => {
  assertEquals(findAsks('Talk soon. Hey, Dot, send a follow-up email to Sarah thanking her for the meeting.'),
    ['send a follow-up email to Sarah thanking her for the meeting']);
});

Deno.test('typed requests to act, not questions', async () => {
  const { wantsAction } = await import('./commands.ts');
  for (const t of ['email Sara the deck', 'Hey Dot, set a meeting with Ali Friday 3pm', 'please send Omar the contract',
    'can you email Hamza about the launch?', 'remind me to call mum at 6', 'on my laptop, update the pricing page',
    'add the dentist on Friday to my calendar']) {
    if (!wantsAction(t)) throw new Error(`should act: ${t}`);
  }
  for (const t of ['what did Sara say?', 'who did I talk to today', 'did I email Sara?', 'when is my meeting with Ali?',
    'summarize my week']) {
    if (wantsAction(t)) throw new Error(`should not act: ${t}`);
  }
});
