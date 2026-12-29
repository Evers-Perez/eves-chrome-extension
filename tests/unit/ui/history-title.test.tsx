// @vitest-environment jsdom
// What a row of the History view goes by, and what the search looks through.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { History } from '../../../src/entrypoints/sidepanel/History.tsx';
import { saveChatTitle, saveConversation } from '../../../src/storage/history.ts';

const REQUEST = 'Go through my open PRs on GitHub';
const TITLE = 'Stale pull requests';

const save = (id: string, text: string) => saveConversation(id, [{ id: 'u', role: 'user', text }]);
const show = () => render(<History currentId="" onOpen={() => undefined} />);
/** The rows' titles, from the top. */
const rows = () => [...document.querySelectorAll('.history-title')].map((el) => el.textContent);

beforeEach(async () => {
  fakeBrowser.reset();
  await save('a', REQUEST);
});
afterEach(cleanup);

describe('a chat in the history', () => {
  it('goes by its first message when it has no title', async () => {
    show();
    expect(await screen.findByRole('button', { name: `Delete “${REQUEST}”` })).toBeDefined();
    expect(rows()).toEqual([REQUEST]);
  });

  it('goes by its title, and so does its Delete button', async () => {
    await saveChatTitle('a', TITLE);
    show();
    expect(await screen.findByRole('button', { name: `Delete “${TITLE}”` })).toBeDefined();
    expect(rows()).toEqual([TITLE]);
  });

  it('changes when its title arrives', async () => {
    show();
    await screen.findByText(REQUEST);
    await saveChatTitle('a', TITLE);
    expect(await screen.findByText(TITLE)).toBeDefined();
    expect(rows()).toEqual([TITLE]);
  });

  it.each([
    ['its title', 'STALE'],
    ['its first message', 'github'],
  ])('is found by a word that only %s has', async (_where, word) => {
    await saveChatTitle('a', TITLE);
    // The search box shows from seven chats on.
    for (let i = 0; i < 6; i++) await save(`other${String(i)}`, `Otters, part ${String(i)}`);
    show();
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search chats' }), {
      target: { value: word },
    });
    expect(rows()).toEqual([TITLE]);
  });
});
