import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { send, setUpAgent, toolResults } from './agent-helpers.ts';

const page = readFileSync(new URL('../fixtures/devtools.html', import.meta.url), 'utf8');

test('reads console messages and network requests', async ({ context, extensionId, llm }) => {
  llm.setPage('/devtools', page);
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/devtools',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_console_messages', arguments: {} }] },
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e1' } }] },
    { toolCalls: [{ name: 'read_console_messages', arguments: { errors_only: true } }] },
    { toolCalls: [{ name: 'read_network_requests', arguments: { pattern: 'missing' } }] },
    { content: 'The data request returns 404.' },
  );
  await send(panel, 'Why does loading data fail?');
  await expect(panel.getByText('The data request returns 404.')).toBeVisible();

  const tools = toolResults(llm);
  // Messages logged before collection started are replayed.
  expect(tools[0]).toContain('[log] page loaded');
  expect(tools[3]).toContain('[warn] loading data');
  expect(tools[3]).toContain('[error] data failed with 404');
  expect(tools[3]).not.toContain('page loaded');
  expect(tools[4]).toMatch(/GET http:\/\/127\.0\.0\.1:\d+\/missing\.json → 404 Fetch/);
});

test('resizes the window', async ({ context, extensionId, llm }) => {
  llm.setPage('/devtools', page);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/devtools' });
  llm.enqueue(
    { toolCalls: [{ name: 'resize_window', arguments: { width: 900, height: 700 } }] },
    { content: 'Resized.' },
  );
  await send(panel, 'Make the window smaller.');
  await expect(panel.getByText('Resized.')).toBeVisible();
  expect(toolResults(llm)[0]).toMatch(/Resized the window to 900x700\. The page now has \d+x\d+/);
});
