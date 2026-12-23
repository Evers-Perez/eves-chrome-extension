// Store and README screenshots (1280×800): the site on the left and the side
// panel on the right, from scripted conversations with the mock server. Run
// with `npm run store:screenshots`; images land in docs/screenshots/, which is
// committed so the README can show them.
import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { startMockLlmServer, type MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent, send } from '../e2e/agent-helpers.ts';
import { expect, test } from '../e2e/fixtures.ts';

const OUT = 'docs/screenshots';
const site = (name: string) =>
  readFileSync(new URL(`../live/sites/${name}.html`, import.meta.url), 'utf8');

// Model names as a user would see them from Ollama.
const MODELS = [
  { id: 'qwen3:27b', capabilities: ['completion', 'tools', 'vision', 'thinking'] },
  { id: 'gemma3:12b', capabilities: ['completion', 'tools', 'vision'] },
  { id: 'llama3.2:3b', capabilities: ['completion', 'tools'] },
];

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

/** Shows the page and the panel side by side, the way Chrome lays them out. */
async function sideBySide(left: Page, panel: Page, file: string) {
  await left.setViewportSize({ width: 880, height: 800 });
  await panel.setViewportSize({ width: 400, height: 800 });
  const [a, b] = await Promise.all([left.screenshot(), panel.screenshot()]);
  const frame = await panel.context().newPage();
  await frame.setViewportSize({ width: 1280, height: 800 });
  await frame.setContent(
    `<body style="margin:0;display:flex;background:#888">
      <img src="data:image/png;base64,${a.toString('base64')}" width="880" height="800">
      <img src="data:image/png;base64,${b.toString('base64')}" width="400" height="800"
        style="border-left:1px solid #555;box-sizing:border-box">
    </body>`,
  );
  await frame.screenshot({ path: `${OUT}/${file}` });
  await frame.close();
}

test('1: browse, an answer from the page', async ({ context, extensionId, llm }) => {
  llm.setPage('/', site('store'));
  llm.setModels(MODELS);
  const { site: shop, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/',
    model: 'qwen3:27b',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  llm.enqueue(
    {
      reasoning: 'The prices are in the product table. I will read the page.',
      toolCalls: [{ name: 'get_page_text', arguments: {} }],
    },
    {
      content:
        'The cheapest is the **Beach pebble set** at **$4.75**, but it is sold out. The cheapest one in stock is the **Smooth river rock** at **$8.50**.\n\n| Rock | Price | Stock |\n| --- | --- | --- |\n| Beach pebble set | $4.75 | Sold out |\n| Smooth river rock | $8.50 | In stock |\n| Flat slate | $12.00 | Sold out |',
    },
  );
  await send(panel, 'Which rock is cheapest here? List the three cheapest.');
  await expect(panel.locator('.message.assistant').last()).toHaveAttribute('aria-busy', 'false');
  await sideBySide(shop, panel, '1-browse.png');
  await panel.emulateMedia({ colorScheme: 'dark' });
  await sideBySide(shop, panel, '1-browse-dark.png');
});

test('2: confirms a risky action', async ({ context, extensionId, llm }) => {
  llm.setPage('/contact', site('contact'));
  llm.setModels(MODELS);
  const { site: page, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/contact',
    model: 'qwen3:27b',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  // Open the panel for the site's tab, as the product does. Without the tab id
  // the panel lists its own task under Other tasks.
  const tab = await panel.evaluate(
    async (url) => (await chrome.tabs.query({ url }))[0]?.id,
    `${llm.url}/contact`,
  );
  if (!tab) throw new Error('The contact page has no tab');
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${String(tab)}`);
  llm.enqueue(
    {
      reasoning: 'Fill the form with batch, then send it.',
      toolCalls: [
        {
          name: 'batch',
          arguments: {
            actions: [
              { tool: 'read_page', args: {} },
              { tool: 'form_input', args: { ref: 'e5', value: 'Ada Lovelace' } },
              { tool: 'form_input', args: { ref: 'e6', value: 'ada@example.com' } },
              { tool: 'form_input', args: { ref: 'e7', value: 'Orders' } },
              {
                tool: 'form_input',
                args: { ref: 'e8', value: 'Has order 1042 shipped yet?' },
              },
            ],
          },
        },
      ],
    },
    {
      content: 'The form is filled in. Sending it now.',
      toolCalls: [{ name: 'click', arguments: { ref: 'e10' } }],
    },
  );
  await send(panel, 'Ask the shop whether my order 1042 has shipped. I am Ada, ada@example.com.');
  const dialog = panel.getByRole('alertdialog');
  await expect(dialog).toContainText('Send message');
  await expect(page.getByLabel('Your name')).toHaveValue('Ada Lovelace');
  await sideBySide(page, panel, '2-approval.png');
});

test('3: welcome page', async ({ context, extensionId }) => {
  // A server on LM Studio's usual port for the welcome page to find.
  let local: MockLlmServer;
  try {
    local = await startMockLlmServer(1234);
  } catch {
    test.skip(true, 'Port 1234 is in use');
    return;
  }
  try {
    local.setModels(MODELS);
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/welcome.html`);
    await page.getByRole('button', { name: 'Find servers' }).click();
    await page.getByRole('button', { name: 'Use this' }).click();
    await page.getByLabel('Model', { exact: true }).selectOption('qwen3:27b');
    await expect(
      page.getByText('Works in Chat and Browse, and can see screenshots.'),
    ).toBeVisible();
    // The third tip is four lines long and would end below the image. Scroll just far
    // enough to show all of it, and keep the page title in view.
    await page.evaluate(() => {
      const tip = [...document.querySelectorAll('li')].find((li) =>
        li.textContent.includes('It can miss some.'),
      );
      const bottom = tip ? tip.getBoundingClientRect().bottom : 0;
      window.scrollBy(0, Math.max(0, Math.ceil(bottom - window.innerHeight + 8)));
    });
    await page.screenshot({ path: `${OUT}/3-welcome.png` });
  } finally {
    await local.close();
  }
});

test('4: shortcuts and schedules', async ({ context, extensionId, llm }) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' } },
      shortcuts: [
        {
          id: 'a',
          name: 'morning-news',
          prompt: 'Summarise the top five stories on the front page.',
          mode: 'browse',
          startUrl: 'https://news.example.com/',
          schedule: { kind: 'weekly', time: '08:00', days: [1, 2, 3, 4, 5] },
          createdAt: 0,
        },
        {
          id: 'b',
          name: 'stock-check',
          prompt: 'Is the slate chip back in stock? Tell me the price if it is.',
          mode: 'browse',
          startUrl: 'https://shop.example.com/slate',
          schedule: { kind: 'interval', everyHours: 6 },
          createdAt: 1,
        },
      ],
    });
  }, llm.url);
  await page.reload();
  await page.getByRole('heading', { name: 'Shortcuts' }).evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await page.screenshot({ path: `${OUT}/4-shortcuts.png` });
});

test('5: files and skills', async ({ context, extensionId, llm }) => {
  llm.setPage('/', site('store'));
  llm.setModels(MODELS);
  const { site: shop, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/',
    model: 'qwen3:27b',
    mode: 'chat',
  });
  await panel.getByLabel('Files to attach').setInputFiles({
    name: 'rock-order-2041.pdf',
    mimeType: 'application/pdf',
    buffer: readFileSync(new URL('../fixtures/invoice.pdf', import.meta.url)),
  });
  await expect(panel.getByRole('list', { name: 'Attached files' })).toBeVisible();
  const box = panel.getByLabel('Message', { exact: true });
  await box.fill('/table');
  await box.press('Enter');
  await box.pressSequentially('of what I ordered');
  llm.enqueue({
    content:
      '| Item | Qty | Price |\n| --- | --- | --- |\n| Flat slate | 2 | $24.00 |\n| Smooth river rock | 1 | $8.50 |\n| Shipping | | $10.00 |\n\n3 rows; the total due is **42.50 EUR**. None left out.',
  });
  await box.press('Enter');
  await expect(panel.getByText('None left out.')).toBeVisible();
  // Show the menu, with skills next to shortcuts.
  await box.fill('/');
  await expect(panel.getByRole('listbox', { name: 'Shortcuts and skills' })).toBeVisible();
  await sideBySide(shop, panel, '5-skills.png');
});
