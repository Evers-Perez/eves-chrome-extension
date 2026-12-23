// @vitest-environment jsdom
// The icon in each place, from the table in docs/design/icons.md.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AgentStep, AssistantTurn } from '../../../src/agent/conversation.ts';
import {
  AttachmentChips,
  SentAttachments,
} from '../../../src/entrypoints/sidepanel/Attachments.tsx';
import { Composer } from '../../../src/entrypoints/sidepanel/Composer.tsx';
import { History } from '../../../src/entrypoints/sidepanel/History.tsx';
import { Message } from '../../../src/entrypoints/sidepanel/Message.tsx';
import type { Attachment } from '../../../src/files/attachments.ts';
import { saveFile } from '../../../src/storage/files.ts';
import { saveConversation } from '../../../src/storage/history.ts';
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ImageIcon,
  PageIcon,
  PaperclipIcon,
  SpinnerIcon,
  StopIcon,
} from '../../../src/ui/icons.tsx';
import { SavedFiles } from '../../../src/ui/SavedFiles.tsx';

const GLYPHS = /[↑■▤▧✕✓▸▾◌]/u;

/** The markup of an icon on its own, to compare with what a component draws. */
function drawn(icon: ReactElement): string {
  const { container, unmount } = render(icon);
  const html = container.innerHTML;
  unmount();
  return html;
}

const iconIn = (element: Element) => element.querySelector('svg')?.outerHTML;

function reply(turn: Partial<AssistantTurn>): ReactElement {
  return (
    <Message
      showThinking
      turn={{
        id: 'a1',
        role: 'assistant',
        content: '',
        reasoning: '',
        status: 'streaming',
        startedAt: 0,
        ...turn,
      }}
    />
  );
}

const file = (kind: Attachment['kind']): Attachment => ({
  id: kind,
  name: `a.${kind}`,
  mimeType: 'application/octet-stream',
  size: 10,
  kind,
  data: btoa('Otters.'),
  ...(kind === 'image' ? { dataUrl: 'data:image/png;base64,' } : { text: 'Otters.' }),
});

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(cleanup);

describe('the step list', () => {
  const step = (status: 'running' | 'done' | 'error'): AgentStep => ({
    id: status,
    kind: 'tool',
    name: 'read_page',
    args: {},
    status,
  });

  it('draws a different icon for a running, a done and a failed step', () => {
    const icons = [
      drawn(<SpinnerIcon size={14} />),
      drawn(<CheckIcon size={14} />),
      drawn(<CloseIcon size={14} />),
    ];
    expect(new Set(icons).size).toBe(3);

    render(reply({ steps: [step('running'), step('done'), step('error')] }));
    const list = screen.getByRole('list', { name: 'Steps' });
    expect(within(list).getAllByRole('listitem').map(iconIn)).toEqual(icons);
    expect(list.textContent).not.toMatch(GLYPHS);
  });
});

describe('the thinking toggle', () => {
  it('points right when closed and down when open', () => {
    const right = drawn(<ChevronRightIcon size={14} />);
    const down = drawn(<ChevronDownIcon size={14} />);
    render(reply({ reasoning: 'Otters.', content: 'Yes.', status: 'done', thinkingMs: 3000 }));
    const toggle = screen.getByRole('button', { name: 'Thinking · 3 s' });
    expect(iconIn(toggle)).toBe(right);
    fireEvent.click(toggle);
    expect(iconIn(toggle)).toBe(down);
    expect(toggle.textContent).toBe('Thinking · 3 s');
  });
});

describe('the page chip on a sent message', () => {
  it('has the page icon before the title', () => {
    const page = { title: 'Otters', url: 'https://example.com/', text: '', truncated: false };
    const icon = drawn(<PageIcon size={14} />);
    render(<Message showThinking turn={{ id: 'u1', role: 'user', text: 'Hi', page }} />);
    const chip = screen.getByTitle(page.url);
    expect(iconIn(chip)).toBe(icon);
    // The space is the gap between the icon and the title. "Page: " is hidden.
    expect(chip.textContent).toBe(' Page: Otters');
  });
});

describe('file icons', () => {
  const files = [file('text'), file('pdf'), file('image')];
  let icons: string[];
  beforeEach(() => {
    const page = drawn(<PageIcon size={14} />);
    icons = [page, page, drawn(<ImageIcon size={14} />)];
  });

  it('tell an image from a text or PDF file above the composer', () => {
    render(
      <AttachmentChips files={files} vision contextBudget={8000} onRemove={() => undefined} />,
    );
    expect(screen.getAllByRole('listitem').map(iconIn)).toEqual(icons);
  });

  it('tell an image from a text or PDF file on a sent message', () => {
    render(<SentAttachments files={files} />);
    expect(screen.getAllByRole('listitem').map(iconIn)).toEqual(icons);
  });

  it('tell an image from a text or PDF file in the saved files', async () => {
    // The list shows the newest file first.
    for (const [i, f] of [...files].reverse().entries()) await saveFile(f, i);
    render(<SavedFiles />);
    expect((await screen.findAllByRole('listitem')).map(iconIn)).toEqual(icons);
  });
});

describe('icon buttons', () => {
  const composer = (streaming: boolean) => (
    <Composer
      disabled={false}
      streaming={streaming}
      onSend={() => true}
      onStop={() => undefined}
      onAttach={() => undefined}
    />
  );
  const button = (name: string) => screen.getByRole('button', { name });

  it('attach, send and stop in the composer', () => {
    const [clip, arrow, stop] = [
      drawn(<PaperclipIcon size={18} />),
      drawn(<ArrowUpIcon size={18} />),
      drawn(<StopIcon size={18} />),
    ];
    const { rerender } = render(composer(false));
    expect(iconIn(button('Attach files'))).toBe(clip);
    expect(iconIn(button('Send'))).toBe(arrow);
    rerender(composer(true));
    expect(iconIn(button('Stop'))).toBe(stop);
  });

  it('remove an attached file', () => {
    const cross = drawn(<CloseIcon size={14} />);
    render(
      <AttachmentChips
        files={[file('text')]}
        vision
        contextBudget={8000}
        onRemove={() => undefined}
      />,
    );
    expect(iconIn(button('Remove a.text'))).toBe(cross);
  });

  it('delete a conversation', async () => {
    const cross = drawn(<CloseIcon size={18} />);
    await saveConversation('c1', [{ id: 'u1', role: 'user', text: 'Otters' }]);
    render(<History currentId="" onOpen={() => undefined} />);
    expect(iconIn(await screen.findByRole('button', { name: 'Delete “Otters”' }))).toBe(cross);
  });
});
