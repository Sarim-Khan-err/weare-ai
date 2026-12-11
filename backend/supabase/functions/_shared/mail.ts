// Building a Gmail API message (RFC 2822, base64url) from a draft.

const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;

/** Keep only well-formed addresses, trimmed and de-duplicated. */
export function validEmails(list: unknown[]): string[] {
  const out = list.map((x) => String(x).trim()).filter((x) => EMAIL.test(x) && !/[\r\n,;<>]/.test(x));
  return [...new Set(out.map((x) => x.toLowerCase()))];
}

/** RFC 2047 encoding so non-ASCII subjects survive; header injection is blocked by removing newlines. */
function header(text: string): string {
  const clean = text.replace(/[\r\n]+/g, ' ').trim();
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${b64(new TextEncoder().encode(clean))}?=`;
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function mimeMessage({ to, subject, body }: { to: string[]; subject: string; body: string }): string {
  const msg = [
    `To: ${validEmails(to).join(', ')}`,
    `Subject: ${header(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(new TextEncoder().encode(body)).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
  return b64(new TextEncoder().encode(msg)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
