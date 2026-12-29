/** TESTS ONLY: canned model replies, so tests and layout work need no keys. Never used by server.ts or Docker. */
import { makeHandler } from './server.ts';

export const calls: string[] = [];
export function installFakeAi() {
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => {
    const prompt = JSON.parse(String(init?.body)).messages.at(-1).content as string;
    calls.push(prompt);
    const content = prompt.includes('The owner asked their assistant')
      ? { actions: [{ kind: 'email', title: 'Email Sara', said: 'email Sara', to: ['Sara'], subject: 'The proposal', body: '[FAKE AI] Hi Sara, the proposal is on its way by Friday.' }] }
      : { summary: '[FAKE AI] You agreed to send Sara the proposal.', side: [], items: [
        { kind: 'task', title: 'Send Sara the proposal', details: 'by Friday', said: "I'll send you the proposal by Friday", owed: 'me', who: 'Sara', due_at: new Date(Date.now() + 864e5).toISOString() },
        { kind: 'task', title: 'Share the brand files', said: "I'll share the brand files tomorrow", owed: 'them', who: 'Sara', due_at: null },
        { kind: 'decision', title: 'Launch moves to March', said: "let's move the launch to March", due_at: null },
        { kind: 'task', title: 'Buy a helicopter', said: 'purchase the helicopter immediately', owed: 'me', who: 'Sara', due_at: null },
      ] };
    return Promise.resolve(Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] }));
  }) as typeof fetch;
}
if (import.meta.main) { installFakeAi(); Deno.serve({ port: Number(Deno.env.get('PORT')) || 8088 }, makeHandler()); }
