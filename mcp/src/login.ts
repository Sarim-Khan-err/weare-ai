import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

import { LOGIN_PORT, LOGIN_REDIRECT } from './config.ts';
import { supabase } from './supabase.ts';

const PAGE = (title: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title>
<body style="background:#0A0B0D;color:#ECEDEE;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="letter-spacing:4px;font-weight:200;font-size:28px">weare</div><p>${body}</p></div></body>`;

function openBrowser(url: string) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
}

/**
 * One-time sign-in: opens Google sign-in in the browser (same account as the app),
 * catches the redirect on localhost, and saves the session to ~/.weare/session.json.
 */
export async function login(): Promise<string> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: LOGIN_REDIRECT, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw error ?? new Error('Could not start sign-in');

  const code = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => {
      server.close();
      reject(new Error('Sign-in timed out after 5 minutes'));
    }, 5 * 60 * 1000);

    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', LOGIN_REDIRECT);
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      const code = url.searchParams.get('code');
      const err = url.searchParams.get('error_description') ?? url.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        code
          ? PAGE('Signed in', 'Signed in. You can close this tab and go back to your terminal.')
          : PAGE('Sign-in failed', `Sign-in failed: ${err ?? 'no code returned'}`),
      );
      clearTimeout(timeout);
      server.close();
      if (code) resolve(code);
      else reject(new Error(err ?? 'No code returned'));
    });
    server.listen(LOGIN_PORT, '127.0.0.1', () => {
      console.error(`Opening your browser to sign in to Weare...\nIf it doesn't open, visit:\n${data.url}\n`);
      openBrowser(data.url);
    });
    server.on('error', (e) => {
      clearTimeout(timeout);
      reject(e);
    });
  });

  const { data: session, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
  return session.user?.email ?? 'your account';
}
