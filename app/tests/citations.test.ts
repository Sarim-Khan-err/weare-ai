import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { splitCitations, stripCitations } from '../src/lib/citations.ts';

describe('splitCitations', () => {
  it('finds square-bracket citations', () => {
    assert.deepEqual(splitCitations('Shahzad suggested it [M2].'), [
      { kind: 'text', text: 'Shahzad suggested it ' },
      { kind: 'cite', ref: 'M2' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('accepts full-width brackets and inner spaces', () => {
    assert.deepEqual(splitCitations('A 【M2】 B [ M10 ]'), [
      { kind: 'text', text: 'A ' },
      { kind: 'cite', ref: 'M2' },
      { kind: 'text', text: ' B ' },
      { kind: 'cite', ref: 'M10' },
    ]);
  });

  it('leaves text without citations alone', () => {
    assert.deepEqual(splitCitations('Nothing to cite'), [{ kind: 'text', text: 'Nothing to cite' }]);
  });

  it('ignores a half-streamed citation', () => {
    assert.deepEqual(splitCitations('Othman said [M'), [{ kind: 'text', text: 'Othman said [M' }]);
  });
});

describe('stripCitations', () => {
  it('removes every citation and the space before it', () => {
    assert.equal(stripCitations('Shahzad [M1] and Othman 【M2】.'), 'Shahzad and Othman.');
  });
});

it('bold and bullets from Markdown answers', () => {
  const parts = splitCitations('* **Sarah:** pitch deck [M19]');
  assert.deepEqual(parts, [
    { kind: 'text', text: '• ' },
    { kind: 'bold', text: 'Sarah:' },
    { kind: 'text', text: ' pitch deck ' },
    { kind: 'cite', ref: 'M19' },
  ]);
  assert.equal(stripCitations('* **Sarah:** deck [M19]'), '• Sarah: deck');
});
