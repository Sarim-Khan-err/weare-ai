import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneStep, preview } from '../src/lib/action-steps.ts';

test('email opens a filled mailto with only real addresses', () => {
  const s = phoneStep({ kind: 'email', title: 'Follow up', draft: { to: ['Sara <sara@acme.co>', 'Omar'], subject: 'Great meeting', body: 'Hi both, thanks!' } });
  assert.equal(s.type, 'url');
  assert.equal((s as { url: string }).url, 'mailto:sara%40acme.co?subject=Great%20meeting&body=Hi%20both%2C%20thanks%21');
});

test('calendar needs a time; computer goes to the agent', () => {
  assert.equal(phoneStep({ kind: 'calendar', title: 'Dinner', draft: {} }).type, 'none');
  assert.equal(phoneStep({ kind: 'calendar', title: 'Dinner', draft: { when: '2026-12-12T19:00:00Z' } }).type, 'calendar');
  assert.equal(phoneStep({ kind: 'computer', title: 'Fix site', draft: { steps: ['Open repo'] } }).type, 'agent');
});

test('preview shows the draft or the steps', () => {
  assert.equal(preview({ kind: 'email', draft: { body: 'Hi' } }), 'Hi');
  assert.equal(preview({ kind: 'computer', draft: { steps: ['a', 'b'] } }), 'a → b');
});
