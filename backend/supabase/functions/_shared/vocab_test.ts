import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert';
import { PAKISTANI_NAMES, WORK_WORDS, topPeople, vocabHint, whisperNames } from './vocab.ts';

Deno.test('people heard most come first; roles and case-duplicates dropped', () => {
  assertEquals(topPeople(['Bilal', 'Ahmed', 'Bilal', 'Teacher', 'Speaker 1', 'ahmed', 'Zaynab', 'bilal']), ['Bilal', 'Ahmed', 'Zaynab']);
  assertEquals(topPeople(Array.from({ length: 80 }, (_, i) => `N${i}`)).length, 30);
});

Deno.test('Whisper gets a short prompt; the model steps get the full Pakistani list', () => {
  const w = whisperNames(['Bilal']);
  assert(w.startsWith('Bilal, Ezo'));
  assert(w.length < 400);
  const h = vocabHint(['Zaynab']);
  assertStringIncludes(h, 'People this person talks about: Zaynab.');
  assertStringIncludes(h, 'Bilal');
  assertStringIncludes(h, 'NUST');
  assertEquals(new Set(PAKISTANI_NAMES).size, PAKISTANI_NAMES.length);
});

Deno.test('work words are in the model hint, without duplicates', () => {
  const h = vocabHint([]);
  assertStringIncludes(h, 'pitch deck');
  assertStringIncludes(h, 'XIAO');
  assertEquals(new Set(WORK_WORDS).size, WORK_WORDS.length);
});
