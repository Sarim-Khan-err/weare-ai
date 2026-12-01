import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mergePeople, sameName } from '../src/lib/names.ts';

describe('sameName', () => {
  const cases: [string, string, boolean][] = [
    ['Shahzad', 'Shehzad', true], // one-letter spelling variant
    ['Ahmed', 'Ahmad', true],
    ['Sarim', 'sarim.', true], // case and punctuation
    ['Othman', 'Usman', false], // different people
    ['Ali', 'Alia', false], // short names must match exactly
    ['Hamza', 'Hamid', false],
  ];
  for (const [a, b, want] of cases) {
    it(`${a} vs ${b} -> ${want}`, () => assert.equal(sameName(a, b), want));
  }
});

describe('mergePeople', () => {
  it('collapses spelling variants and joins what each said', () => {
    const merged = mergePeople([
      { title: 'Shahzad', details: 'Suggested Urdu summaries' },
      { title: 'Othman', details: 'Wants dark and light modes' },
      { title: 'Shehzad', details: 'Will share the deck' },
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].title, 'Shahzad'); // first spelling wins
    assert.equal(merged[0].details, 'Suggested Urdu summaries; Will share the deck');
  });

  it('does not repeat identical details or mutate the input', () => {
    const input = [
      { title: 'Ali', details: 'Sent the file' },
      { title: 'ali', details: 'Sent the file' },
    ];
    const merged = mergePeople(input);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].details, 'Sent the file');
    assert.equal(input[0].details, 'Sent the file');
  });
});
