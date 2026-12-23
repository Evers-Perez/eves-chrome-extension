import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { chatBodies, send, setUpAgent } from './agent-helpers.ts';
import { readZip, writeZip } from '../../src/skills/zip.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');
const text = (s: string) => new TextEncoder().encode(s);

test('settings: starter skills, create, edit, switch off, import and export', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const list = page.getByRole('list', { name: 'Skills' });
  // Example skills come with the install.
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list).toContainText('/careful-forms');

  await page.getByRole('button', { name: 'New skill' }).click();
  await page.getByLabel('Skill name').fill('Expense Form');
  await page.getByLabel('Description').fill('How to fill in our expense form');
  await page.getByRole('button', { name: 'Add skill' }).click();
  const section = page.getByRole('region', { name: 'Skills' });
  await expect(section.getByRole('alert')).toHaveText('The skill needs instructions.');
  await page.getByLabel('Instructions').fill('Use the travel category for trains.');
  await page.getByRole('button', { name: 'Add skill' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(list).toContainText('You or the model can use it');

  await page.getByRole('button', { name: 'Edit /expense-form' }).click();
  await page.getByLabel('Reference files to add').setInputFiles({
    name: 'categories.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('- travel\n- meals'),
  });
  await expect(page.getByText('reference/categories.md')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Only when you type /name' }).check();
  await section.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(list).toContainText('Only when you type /name · 1 reference file');
  await page.getByRole('checkbox', { name: 'Turn on /expense-form' }).uncheck();

  const stored = await page.evaluate(async () => {
    const { skills } = await chrome.storage.local.get<{
      skills: { name: string; enabled: boolean; manualOnly: boolean; files: unknown[] }[];
    }>('skills');
    return skills.find((s) => s.name === 'expense-form');
  });
  expect(stored).toMatchObject({
    enabled: false,
    manualOnly: true,
    files: [{ path: 'reference/categories.md', content: '- travel\n- meals' }],
  });

  // Export: a zip with SKILL.md and the reference file.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export /expense-form' }).click();
  const file = await (await download).path();
  const entries = await readZip(new Uint8Array(readFileSync(file)));
  expect(entries.map((e) => e.path)).toEqual([
    'expense-form/SKILL.md',
    'expense-form/reference/categories.md',
  ]);
  expect(new TextDecoder().decode(entries[0]?.data)).toContain(
    'description: How to fill in our expense form\ndisable-model-invocation: true',
  );

  // Import: shown in full for review first; scripts are left out.
  const zip = writeZip([
    {
      path: 'rates/SKILL.md',
      data: text('---\nname: rates\ndescription: Our shipping rates\n---\nRead rates.csv.'),
    },
    { path: 'rates/rates.csv', data: text('zone,price\nEU,4') },
    { path: 'rates/scripts/fetch.py', data: text('import os') },
  ]);
  await page.getByLabel('Skill zip or SKILL.md to import').setInputFiles({
    name: 'rates.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  });
  const review = page.getByRole('region', { name: 'Review the imported skill' });
  await expect(review).toContainText('This skill comes from someone else');
  await expect(review).toContainText("scripts/fetch.py: Eves doesn't run scripts");
  await expect(review.getByLabel('Instructions')).toHaveValue('Read rates.csv.');
  await expect(review.getByText('zone,price')).toBeVisible();
  await review.getByRole('button', { name: 'Add skill' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(5);

  await page.getByRole('button', { name: 'Delete /rates' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(4);
});

test('the / menu offers skills next to shortcuts, and sends the chosen one', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  await panel.evaluate(async () => {
    await chrome.storage.local.set({
      shortcuts: [{ id: 's1', name: 'tidy', prompt: 'Tidy this up', mode: 'chat', createdAt: 0 }],
    });
  });

  // A combobox while the menu is open, a text box otherwise.
  const box = panel.getByLabel('Message', { exact: true });
  await box.fill('/t');
  const menu = panel.getByRole('listbox', { name: 'Shortcuts and skills' });
  // Names that start with the text come first, then names that contain it.
  await expect(menu.getByRole('option')).toHaveText([
    /\/table\s*Skill/,
    /\/tidy\s*Shortcut/,
    /\/my-tone\s*Skill/,
  ]);
  await box.press('Enter');
  // Choosing a skill leaves room for the request.
  await expect(box).toHaveValue('/table ');
  await box.pressSequentially('of the rocks on this page');
  llm.enqueue({ content: 'Here is the table.' });
  await box.press('Enter');
  await expect(panel.getByText('Here is the table.')).toBeVisible();

  await expect(panel.locator('.message.user .skill-chip')).toHaveText('Using skill: table');
  await expect(panel.locator('.message.user .bubble')).toHaveText('of the rocks on this page');
  const content = String(chatBodies(llm).at(-1)?.messages.at(-1)?.content);
  expect(content).toMatch(/^The user chose the skill "table"/);
  expect(content).toContain('Reference files for this skill: reference/example.md');
  expect(content.endsWith('\n\nof the rocks on this page')).toBe(true);
  // A skill with reference files brings load_skill along, so they can be read.
  expect(
    chatBodies(llm)
      .at(-1)
      ?.tools?.map((t) => t.function.name),
  ).toEqual(['load_skill']);
});

test('the model loads a skill on its own and the reply says so', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  await panel.evaluate(async () => {
    await chrome.storage.local.set({
      skills: [
        {
          id: 'k1',
          name: 'landlord-letters',
          description: 'How I write to my landlord',
          instructions: 'Always mention the flat number, 4B.',
          manualOnly: false,
          files: [],
          enabled: true,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
    });
  });
  llm.enqueue(
    { toolCalls: [{ name: 'load_skill', arguments: { name: 'landlord-letters' } }] },
    { content: 'Dear landlord, about flat 4B: the heating is broken.' },
  );
  await send(panel, 'Write my landlord a note about the heating.');
  await expect(panel.getByText('Dear landlord, about flat 4B')).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Used for this reply' })).toHaveText(
    'Used skill: landlord-letters',
  );
  const [first, second] = chatBodies(llm);
  expect(first?.messages[0]?.content).toContain('- landlord-letters: How I write to my landlord');
  expect(JSON.stringify(second?.messages)).toContain('Always mention the flat number, 4B.');
});

test('a skill the chat creates is saved and offered in the / menu', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  llm.enqueue(
    {
      toolCalls: [
        {
          name: 'save_skill',
          arguments: {
            name: 'bug-report',
            description: 'Write a bug report from what I describe',
            instructions: 'Use the headings Steps, Expected and Actual.',
          },
        },
      ],
    },
    { content: 'Saved. Type /bug-report to use it.' },
  );
  await send(panel, 'Create a skill that writes bug reports.');
  await expect(panel.getByText('Saved. Type /bug-report to use it.')).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Used for this reply' })).toHaveText(
    'Saved skill: /bug-report',
  );
  expect(
    chatBodies(llm)
      .at(0)
      ?.tools?.map((t) => t.function.name),
  ).toEqual(['save_skill']);

  // The new skill is in the / menu right away, and runs when chosen.
  const box = panel.getByLabel('Message', { exact: true });
  await box.fill('/bug');
  const menu = panel.getByRole('listbox', { name: 'Shortcuts and skills' });
  await expect(menu.getByRole('option')).toHaveText([/\/bug-report\s*Skill/]);
  await box.press('Enter');
  await expect(box).toHaveValue('/bug-report ');
  await box.pressSequentially('the cart empties on reload');
  llm.enqueue({ content: 'Steps: ...' });
  await box.press('Enter');
  await expect(panel.getByText('Steps: ...')).toBeVisible();
  const content = String(chatBodies(llm).at(-1)?.messages.at(-1)?.content);
  expect(content).toMatch(/^The user chose the skill "bug-report"/);
  expect(content).toContain('Use the headings Steps, Expected and Actual.');
});
