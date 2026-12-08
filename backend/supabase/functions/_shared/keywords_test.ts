import { assertEquals } from 'jsr:@std/assert';
import { searchWords } from './keywords.ts';

Deno.test('keeps names and topics, drops question and time words', () => {
  assertEquals(searchWords('What did Ahmed say about the NUST hackathon last month?'), 'ahmed:* | nust:* | hackathon:*');
  assertEquals(searchWords('pichle hafte Bilal ne pricing ke baare mein kya kaha'), 'bilal:* | pricing:*');
});

Deno.test('nothing worth searching gives null; output is safe for to_tsquery', () => {
  assertEquals(searchWords('what happened today?'), null);
  assertEquals(searchWords('kya hua?'), null);
  assertEquals(searchWords("it's O'Brien's & | ! (deck)"), 'brien:* | deck:*');
});
