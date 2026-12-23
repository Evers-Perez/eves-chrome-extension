// @vitest-environment jsdom
// What the composer, the history and the recorded shortcut view say, from
// docs/design/copy-deck-panel.md.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AssistantTurn } from '../../../src/agent/conversation.ts';
import { Composer } from '../../../src/entrypoints/sidepanel/Composer.tsx';
import { DemoDraft } from '../../../src/entrypoints/sidepanel/DemoDraft.tsx';
import { History } from '../../../src/entrypoints/sidepanel/History.tsx';
import { Message } from '../../../src/entrypoints/sidepanel/Message.tsx';
import type { SavedFile } from '../../../src/storage/files.ts';
import { saveConversation } from '../../../src/storage/history.ts';
import { saveShortcut } from '../../../src/storage/shortcuts.ts';

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(cleanup);

describe('the composer', () => {
  const composer = (props: { streaming?: boolean; savedFiles?: SavedFile[] }) => (
    <Composer
      disabled={false}
      streaming={props.streaming ?? false}
      onSend={() => true}
      onStop={() => undefined}
      onAttach={() => undefined}
      onReference={() => undefined}
      savedFiles={props.savedFiles ?? []}
    />
  );
  const button = (name: string) => screen.getByRole('button', { name });

  it('invites a message to Eves when it is given no placeholder', () => {
    render(composer({}));
    expect(screen.getByLabelText('Message').getAttribute('placeholder')).toBe('Ask Eves');
  });

  it('says what each icon button does in its tooltip', () => {
    const { rerender } = render(composer({}));
    expect(button('Attach files').title).toBe('Attach files');
    expect(button('Send').title).toBe('Send (Enter)');
    rerender(composer({ streaming: true }));
    expect(button('Stop').title).toBe('Stop');
  });

  it('tells a saved file from a pinned one in the @ menu', () => {
    const file = (name: string, pinned: boolean): SavedFile => ({
      id: name,
      name,
      mimeType: 'text/plain',
      size: 10,
      kind: 'text',
      addedAt: 0,
      pinned,
      description: 'Otters.',
    });
    render(composer({ savedFiles: [file('lease.txt', false), file('cv.txt', true)] }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: '@' } });
    const menu = screen.getByRole('listbox', { name: 'Saved files' });
    const kindOf = (name: RegExp, kind: string) =>
      within(within(menu).getByRole('option', { name })).getByText(kind);
    expect(kindOf(/lease\.txt/, 'Saved file')).toBeDefined();
    expect(kindOf(/cv\.txt/, 'Pinned file')).toBeDefined();
  });
});

describe('a reply that reached the step limit', () => {
  it('says so, and what to do', () => {
    const turn: AssistantTurn = {
      id: 'a1',
      role: 'assistant',
      content: '',
      reasoning: '',
      status: 'done',
      finishReason: 'max_steps',
      startedAt: 0,
      steps: [],
    };
    render(<Message showThinking turn={turn} />);
    expect(screen.getByText(/step limit/).textContent).toBe(
      'Reached the step limit before finishing. Raise it in the settings, or ask again to continue.',
    );
  });
});

describe('the history', () => {
  const history = <History currentId="" onOpen={() => undefined} />;

  it('says when there are no saved chats', async () => {
    render(history);
    expect(await screen.findByText('No saved chats yet.')).toBeDefined();
  });

  it('searches chats and says when none match', async () => {
    for (let i = 0; i < 7; i++) {
      await saveConversation(`c${String(i)}`, [{ id: 'u1', role: 'user', text: 'Otters' }]);
    }
    render(history);
    const search = await screen.findByRole('searchbox', { name: 'Search chats' });
    expect(search.getAttribute('placeholder')).toBe('Search chats');
    fireEvent.change(search, { target: { value: 'granite' } });
    expect(screen.getByText('No chats match “granite”.')).toBeDefined();
  });
});

describe('the recorded shortcut view', () => {
  function open() {
    render(
      <DemoDraft
        steps={[
          { kind: 'navigate', url: 'https://example.com/' },
          { kind: 'click', target: { role: 'button', name: 'Save' } },
        ]}
        onRun={() => undefined}
        onClose={() => undefined}
      />,
    );
    return within(screen.getByRole('region', { name: 'New shortcut' }));
  }
  function save(view: ReturnType<typeof open>, name: string) {
    fireEvent.change(view.getByLabelText('Shortcut name'), { target: { value: name } });
    fireEvent.click(view.getByRole('button', { name: 'Save shortcut' }));
    return view.findByRole('alert');
  }

  it('is a new shortcut the person can run now', () => {
    const view = open();
    expect(view.getByRole('heading', { name: 'New shortcut' })).toBeDefined();
    expect(view.getByRole('button', { name: 'Run now' })).toBeDefined();
  });

  it('says what Eves could not do when saving throws an unknown error', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('Quota exceeded.'));
    const alert = await save(open(), 'order');
    expect(alert.textContent).toBe("Eves couldn't save the shortcut. Try again. (Quota exceeded.)");
  });

  it('shows a shortcut error as it was written', async () => {
    await saveShortcut({ name: 'order', prompt: 'Order rocks.', mode: 'chat' });
    const alert = await save(open(), 'order');
    expect(alert.textContent).toMatch(/\/order/);
    expect(alert.textContent).not.toMatch(/Eves couldn't/);
  });
});
