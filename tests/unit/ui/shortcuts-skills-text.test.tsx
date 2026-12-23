// @vitest-environment jsdom
// What the Shortcuts and Skills sections of the settings page say, from
// docs/design/copy-deck-pages.md.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '../../../src/entrypoints/options/App.tsx';
import { Shortcuts } from '../../../src/entrypoints/options/Shortcuts.tsx';
import { Skills } from '../../../src/entrypoints/options/Skills.tsx';
import { saveShortcut } from '../../../src/storage/shortcuts.ts';
import { saveSkill } from '../../../src/storage/skills.ts';
import { scheduleStateItem, type ScheduleState } from '../../../src/workflows/schedule-state.ts';

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Makes the next save fail with an exception that no class of ours describes. */
function breakStorage() {
  vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new TypeError('Quota exceeded.'));
}

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

describe('the intros', () => {
  it('say what shortcuts and skills are', async () => {
    // The page tests the connection when it opens.
    vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    render(<App />);
    const shortcuts = within(await screen.findByRole('region', { name: 'Shortcuts' }));
    expect(shortcuts.getByText(/^Prompts/).textContent).toBe(
      'Prompts you save and run by typing /name in the side panel.',
    );
    const skills = within(screen.getByRole('region', { name: 'Skills' }));
    expect(skills.getByText(/^Instructions you/).textContent).toBe(
      'Instructions you save and use by typing /name in the side panel. Eves never runs scripts from them.',
    );
  });
});

describe('a shortcut', () => {
  const newForm = async () => within(await screen.findByRole('group', { name: 'New shortcut' }));

  it('says where a task starts, with and without a start page', async () => {
    render(<Shortcuts />);
    expect((await newForm()).getByText(/new tab/).textContent).toBe(
      "Eves opens this page in a new tab and starts there. Without one, /name starts in the tab you're on and a scheduled task opens a new tab.",
    );
  });

  it('has a schedule that is off until one is chosen', async () => {
    render(<Shortcuts />);
    const form = await newForm();
    const schedule = form.getByLabelText<HTMLSelectElement>('Schedule');
    expect([...schedule.options].map((o) => o.text)).toEqual([
      'Off',
      'Every day',
      'On certain days',
      'Every few hours',
    ]);
    expect(schedule.value).toBe('off');
    expect(form.queryByText(/background tab/)).toBeNull();
    fireEvent.change(schedule, { target: { value: 'daily' } });
    expect(form.getByText(/background tab/).textContent).toBe(
      'Eves runs it in a background tab, and if the browser was closed, runs it when the browser next starts. If Eves needs your approval you get a notification, and no answer in 10 minutes counts as Deny.',
    );
  });

  it.each<[string, ScheduleState, RegExp]>([
    ['is running', { running: true, lastRunAt: 1 }, / Working…$/],
    ['worked', { lastRunAt: 1, lastStatus: 'done' }, / Last run .+, done\.$/],
    ['failed', { lastRunAt: 1, lastStatus: 'error' }, / Last run .+, failed\.$/],
  ])('says how the last run went when it %s', async (_name, state, text) => {
    const saved = await saveShortcut({
      name: 'news',
      prompt: 'Read the news.',
      mode: 'chat',
      schedule: { kind: 'daily', time: '08:00' },
    });
    await scheduleStateItem.setValue({ [saved.id]: state });
    render(<Shortcuts />);
    await waitFor(() => {
      expect(screen.getByText(/^Every day at 08:00\./).textContent).toMatch(text);
    });
  });

  it('says what Run now does, and what happens next', async () => {
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
    await saveShortcut({ name: 'news', prompt: 'Read the news.', mode: 'chat' });
    render(<Shortcuts />);
    const run = await screen.findByRole('button', { name: 'Run now' });
    expect(run.title).toBe('Run now in a background tab');
    fireEvent.click(run);
    expect(screen.getByRole('status').textContent).toBe(
      "Started. You'll get a notification when it's done.",
    );
  });

  async function save(name: string) {
    render(<Shortcuts />);
    const form = await newForm();
    type(form.getByLabelText('Name'), name);
    type(form.getByLabelText('Prompt'), 'Read the news.');
    fireEvent.click(form.getByRole('button', { name: 'Add shortcut' }));
    return (await form.findByRole('alert')).textContent;
  }

  it('says what Eves could not do when saving throws an unknown error', async () => {
    breakStorage();
    expect(await save('news')).toBe(
      "Eves couldn't save the shortcut. Try again. (Quota exceeded.)",
    );
  });

  it('shows a shortcut error as it was written', async () => {
    await saveShortcut({ name: 'news', prompt: 'Read the news.', mode: 'chat' });
    expect(await save('news')).toBe("There's already a shortcut named /news.");
  });
});

describe('a skill', () => {
  const draft = { description: 'Do it well', instructions: 'Step one.' };
  const newSkill = async () => {
    render(<Skills />);
    fireEvent.click(await screen.findByRole('button', { name: 'New skill' }));
  };

  it('names what it asks for', async () => {
    await newSkill();
    expect(screen.getByLabelText('Instructions').getAttribute('placeholder')).toBe(
      'What to do, step by step, in Markdown',
    );
    expect(screen.getByRole('checkbox', { name: 'Only when you type /name' })).toBeDefined();
  });

  it('says in the list who can use it, and has a switch that says On', async () => {
    await saveSkill({ ...draft, name: 'typed', manualOnly: true });
    await saveSkill({ ...draft, name: 'open', manualOnly: false });
    render(<Skills />);
    const list = await screen.findByRole('list', { name: 'Skills' });
    const [open, typed] = within(list).getAllByRole('listitem');
    if (!open || !typed) throw new Error('Expected two skills.');
    expect(within(typed).getByText('Only when you type /name')).toBeDefined();
    expect(within(open).getByText('You or the model can use it')).toBeDefined();
    expect(within(typed).getByRole('checkbox', { name: 'Turn on /typed' })).toBeDefined();
    expect(within(typed).getByText('On')).toBeDefined();
  });

  it('says which file it can not use, and what to add instead', async () => {
    await newSkill();
    fireEvent.change(screen.getByLabelText('Reference files to add'), {
      target: { files: [new File(['x'], 'logo.png')] },
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      "A skill can't use logo.png. Add a text file, such as Markdown, CSV or JSON.",
    );
  });

  async function save(name: string) {
    await newSkill();
    type(screen.getByLabelText('Skill name'), name);
    type(screen.getByLabelText('Description'), draft.description);
    type(screen.getByLabelText('Instructions'), draft.instructions);
    fireEvent.click(screen.getByRole('button', { name: 'Add skill' }));
    return (await screen.findByRole('alert')).textContent;
  }

  it('says that Eves could not save it when saving throws an unknown error', async () => {
    breakStorage();
    expect(await save('tone')).toBe("Eves couldn't save the skill. Try again. (Quota exceeded.)");
  });

  it('shows a skill error as it was written', async () => {
    await saveSkill({ ...draft, name: 'tone', manualOnly: false });
    expect(await save('tone')).toBe('There is already a skill named /tone.');
  });
});

describe('importing a skill', () => {
  async function choose(file: File) {
    render(<Skills />);
    fireEvent.change(await screen.findByLabelText('Skill zip or SKILL.md to import'), {
      target: { files: [file] },
    });
  }

  it('has a button for a file, with the kinds of file in its tooltip', async () => {
    render(<Skills />);
    const button = await screen.findByRole('button', { name: 'Import file' });
    expect(button.title).toBe('Import a zip or SKILL.md');
  });

  it('says that Eves could not import it when reading throws an unknown error', async () => {
    const file = new File([''], 'SKILL.md');
    file.text = () => Promise.reject(new TypeError('The file moved.'));
    await choose(file);
    expect((await screen.findByRole('alert')).textContent).toBe(
      "Eves couldn't import the skill. Try again. (The file moved.)",
    );
  });

  it('shows a file format error as it was written', async () => {
    const file = new File([''], 'SKILL.md');
    file.text = () => Promise.resolve('---\ndescription: d\n---\nBody');
    await choose(file);
    expect((await screen.findByRole('alert')).textContent).toBe('The skill header has no name.');
  });

  it('asks the person to read a skill that someone else wrote', async () => {
    const file = new File([''], 'SKILL.md');
    file.text = () => Promise.resolve('---\nname: rates\ndescription: d\n---\nBody');
    await choose(file);
    const review = await screen.findByRole('region', { name: 'Review the imported skill' });
    expect(within(review).getByText(/someone else/).textContent).toBe(
      "This skill comes from someone else, so read its instructions and files before you add it. Eves never runs its scripts, and it can't change your site permissions or skip approvals.",
    );
  });
});
