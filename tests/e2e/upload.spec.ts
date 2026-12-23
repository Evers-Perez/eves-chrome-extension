import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { send, setUpAgent, toolResults } from './agent-helpers.ts';

const upload = readFileSync(new URL('../fixtures/upload.html', import.meta.url), 'utf8');

test('uploads written and downloaded files, after confirmation', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/upload', upload);
  llm.setPage('/files/report.csv', 'name,qty\nslate,3\n');
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/upload',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    {
      toolCalls: [
        { name: 'upload_file', arguments: { ref: 'e1', name: 'notes.txt', content: 'hello file' } },
      ],
    },
    {
      toolCalls: [
        { name: 'upload_file', arguments: { ref: 'e2', url: `${llm.url}/files/report.csv` } },
      ],
    },
    { content: 'Both uploaded.' },
  );
  await send(panel, 'Upload a note, then the report.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(
    dialog.getByText('Upload "notes.txt" (10 B, from text Eves wrote) to "Attachment"', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(dialog.getByText(/sends a file to the site/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(site.locator('#out')).toHaveText('input: notes.txt text/plain 10 hello file');

  await expect(dialog.getByText(/Upload "report\.csv"/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Both uploaded.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(/^drop: report\.csv text\/html 17 name,qty/);
  expect(toolResults(llm)[2]).toContain('Dropped "report.csv"');
});
