import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnedContacts, parseRecipients, phoneStep, preview, recipientLine, stage } from '../src/lib/action-steps.ts';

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

const contacts = { sara: 'sara@acme.com' };

test('recipients: addresses heard, then remembered names, else the name stays', () => {
  const a = (to: string[], said = 'email them') => ({ title: 'Email', said, draft: { to } });
  assert.equal(recipientLine(a(['Sara', 'Hamza', 'Ali <ali@x.io>']), contacts), 'sara@acme.com, Hamza, ali@x.io');
});

test('"email me" goes to the owner', () => {
  const me = 'owner@gmail.com';
  assert.equal(recipientLine({ title: 'Email yourself a test', said: 'email me a test saying hello', draft: { to: [] } }, {}, me), me);
  assert.equal(recipientLine({ title: 'Email', said: 'email Sara and me', draft: { to: ['Sara', 'me'] } }, contacts, me), `sara@acme.com, ${me}`);
  assert.equal(recipientLine({ title: 'Email Sara', said: 'email Sara', draft: { to: [] } }, {}, me), '');
});

test('recipients are complete only when every part is an address', () => {
  assert.deepEqual(parseRecipients('sara@acme.com, Hamza'), { emails: ['sara@acme.com'], complete: false });
  assert.deepEqual(parseRecipients('sara@acme.com; ali@x.io'), { emails: ['sara@acme.com', 'ali@x.io'], complete: true });
  assert.equal(parseRecipients('  ').complete, false);
});

test('names are remembered only when they line up with the addresses used', () => {
  assert.deepEqual(learnedContacts({ to: ['Hamza'] }, ['Hamza@X.com']), [{ name: 'hamza', email: 'hamza@x.com' }]);
  assert.deepEqual(learnedContacts({ to: ['Hamza', 'Ali'] }, ['h@x.com']), []);
});

test('card stage: decide, working on the laptop, finished or failed there', () => {
  assert.equal(stage({ kind: 'email', status: 'proposed' }), 'decide');
  assert.equal(stage({ kind: 'computer', status: 'approved' }), 'working');
  assert.equal(stage({ kind: 'computer', status: 'done' }), 'finished');
  assert.equal(stage({ kind: 'computer', status: 'dismissed' }), 'failed');
});
