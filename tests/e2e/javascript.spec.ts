import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { chatBodies, send, setUpAgent, toolResults } from './agent-helpers.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

test('the javascript tool is offered only when allowed, and asks on ask sites', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/form',
    agent: { allowJavaScript: true },
  });
  llm.enqueue(
    {
      toolCalls: [
        {
          name: 'javascript',
          arguments: {
            code: "document.getElementById('name').value = 'Grace';\nreturn { title: document.title, n: 1 + 1 };",
          },
        },
      ],
    },
    { content: 'Done.' },
  );
  await send(panel, 'Set the name with a script.');
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText(/Run this script:/)).toContainText("value = 'Grace'");
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Done.')).toBeVisible();
  await expect(site.locator('#name')).toHaveValue('Grace');
  expect(toolResults(llm)[0]).toContain('"title": "Order form"');
  expect(chatBodies(llm)[0]?.tools?.map((t) => t.function.name)).toContain('javascript');
});

test('the javascript tool is not offered by default', async ({ context, extensionId, llm }) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  llm.enqueue({ content: 'Hi.' });
  await send(panel, 'Hello');
  await expect(panel.getByText('Hi.')).toBeVisible();
  expect(chatBodies(llm)[0]?.tools?.map((t) => t.function.name)).not.toContain('javascript');
});
