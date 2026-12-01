// Smoke test: start the server over stdio like an agent would, list tools, call one.
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/smoke.ts [tool] [jsonArgs]

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const [tool = 'open_tasks', args = '{}'] = process.argv.slice(2);

const client = new Client({ name: 'weare-smoke', version: '0.0.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'src/index.ts'],
    stderr: 'ignore',
  }),
);

const { tools } = await client.listTools();
console.log('tools:', tools.map((t) => t.name).join(', '));

const result = await client.callTool({ name: tool, arguments: JSON.parse(args) });
console.log(`${tool} ->`, result.isError ? 'ERROR' : 'ok');
for (const c of result.content as { type: string; text?: string }[]) console.log(c.text);

await client.close();
