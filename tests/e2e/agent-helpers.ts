// Shared set-up for browse-mode tests: a site tab, settings, and the panel.
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { expect } from './fixtures.ts';

export async function setUpAgent(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  options: {
    path: string;
    model?: string;
    mode?: 'chat' | 'browse';
    permissions?: Record<string, unknown>;
    agent?: Record<string, unknown>;
  },
): Promise<{ site: Page; panel: Page }> {
  const site = await context.newPage();
  await site.goto(`${llm.url}${options.path}`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  await panel.evaluate(
    async (s) => {
      await chrome.storage.local.set({ settings: s });
    },
    {
      server: { baseUrl: llm.url, apiKey: '', model: options.model ?? 'mock-text' },
      mode: options.mode ?? 'browse',
      permissions: options.permissions ?? {},
      agent: options.agent ?? {},
    },
  );
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(
    panel.getByRole('radio', { name: options.mode === 'chat' ? 'Chat' : 'Browse' }),
  ).toHaveAttribute('aria-checked', 'true');
  return { site, panel };
}

/** Text of the conversation entries in the History view. */
export async function openHistory(panel: Page) {
  await panel.getByRole('button', { name: 'History', exact: true }).click();
  return panel.getByRole('region', { name: 'History' });
}

export async function send(panel: Page, text: string): Promise<void> {
  await panel.getByRole('textbox', { name: 'Message' }).fill(text);
  await panel.keyboard.press('Enter');
}

export function chatBodies(llm: MockLlmServer) {
  return llm.requests
    .filter((r) => r.path === '/v1/chat/completions')
    .map(
      (r) =>
        r.body as {
          messages: { role: string; content: unknown }[];
          tools?: { function: { name: string } }[];
        },
    );
}

/** The tool results the model saw in its last request, in order. */
export function toolResults(llm: MockLlmServer): string[] {
  return (chatBodies(llm).at(-1)?.messages ?? [])
    .filter((m) => m.role === 'tool')
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
}
