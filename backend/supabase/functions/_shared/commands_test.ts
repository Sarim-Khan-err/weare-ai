import { assertEquals } from 'jsr:@std/assert';
import { findAsks, findForgetCommand as f } from './commands.ts';

Deno.test('forget this recording', () => {
  assertEquals(f('blah blah. Ezo, forget that.'), { scope: 'this' });
  assertEquals(f('Hey Izo delete this please'), { scope: 'this' });
  assertEquals(f('Eso, forget it.'), { scope: 'this' });
});
Deno.test('forget a window', () => {
  assertEquals(f('Ezo, forget the last 10 minutes.'), { scope: 'window', minutes: 10 });
  assertEquals(f('okay ezo please delete the last two hours'), { scope: 'window', minutes: 120 });
  assertEquals(f('Ezo forget the past hour'), { scope: 'window', minutes: 60 });
});
Deno.test('Roman Urdu', () => {
  assertEquals(f('Ezo, yeh bhool jao.'), { scope: 'this' });
  assertEquals(f('Ezo isay delete karo'), { scope: 'this' });
  assertEquals(f('Ezo pichle das minute bhool jao'), { scope: 'window', minutes: 10 });
  assertEquals(f('ezo pichle 2 ghante mita do'), { scope: 'window', minutes: 120 });
});
Deno.test('no command without the wake word, or when just talking about forgetting', () => {
  assertEquals(f('Please forget that, it was a joke.'), null);
  assertEquals(f('I always forget the last 10 minutes of meetings.'), null);
  assertEquals(f('Ezo is a great product. We should not forget to ship the deck to Ahmed by Thursday.'), null);
  assertEquals(f('The Ezo launch is next week.'), null);
  assertEquals(f("Ezo, don't forget it's Friday."), null);
  assertEquals(f('Ezo yeh mat bhool jao'), null);
});
Deno.test('caps very long windows at a day', () => {
  assertEquals(f('Ezo forget the last 5000 hours'), { scope: 'window', minutes: 1440 });
});

Deno.test('Roman Urdu forget, as transliterated from a Hindi-script transcript', () => {
  assertEquals(f('Ye baat private thi, izo ye bhool jao.'), { scope: 'this' });
  assertEquals(f('yeh baat private thi. Izo, yeh bhool jaao'), { scope: 'this' });
});

Deno.test('wake word heard as "ijo" / "ejo"', () => {
  assertEquals(f('Ye baat private thi, ijo ye bhool jao.'), { scope: 'this' });
  assertEquals(f('Ejo, forget that.'), { scope: 'this' });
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
  assertEquals(findAsks('Nice meeting you. Hey Ezo, can you send a follow-up email to all the founders I met today? Thanks.'),
    ['send a follow-up email to all the founders I met today']);
  assertEquals(findAsks('Okay Ezo book me a hotel in the Bay Area for Friday.'), ['book me a hotel in the Bay Area for Friday']);
});

Deno.test('findAsks: skips forget commands, short fragments and plain mentions', () => {
  assertEquals(findAsks('Ezo, forget that.'), []);
  assertEquals(findAsks('Ezo, okay.'), []);
  assertEquals(findAsks('I told him about my band. It records everything.'), []);
});
