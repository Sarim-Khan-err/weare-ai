import { assertEquals, assertStringIncludes } from 'jsr:@std/assert';
import { mimeMessage, validEmails } from './mail.ts';

const decode = (raw: string) => atob(raw.replace(/-/g, '+').replace(/_/g, '/'));

Deno.test('only real addresses, no header injection', () => {
  assertEquals(validEmails(['Sara@x.com', 'sara@x.com', 'Sara', 'a@b.com\r\nBcc: evil@x.com', 'b@c.io']), ['sara@x.com', 'b@c.io']);
});

Deno.test('builds a Gmail message with a plain-text body', () => {
  const m = decode(mimeMessage({ to: ['sara@x.com'], subject: 'Thanks\r\nBcc: evil@x.com', body: 'Hi Sara' }));
  assertStringIncludes(m, 'To: sara@x.com\r\n');
  assertStringIncludes(m, 'Subject: Thanks Bcc: evil@x.com\r\n');
  assertStringIncludes(m, btoa('Hi Sara'));
});

Deno.test('non-English subjects are encoded', () => {
  assertStringIncludes(decode(mimeMessage({ to: ['a@b.co'], subject: 'Shukriya — kal', body: '' })), '=?UTF-8?B?');
});
