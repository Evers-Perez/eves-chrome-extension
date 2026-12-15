import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { saveShortcut, ShortcutError } from '../../../src/storage/shortcuts.ts';
import {
  deleteSkill,
  listSkills,
  pickableSkills,
  saveSkill,
  seedStarterSkills,
  SkillError,
  updateSkill,
} from '../../../src/storage/skills.ts';

const draft = { description: 'Do it well', instructions: 'Step one.', manualOnly: false };

describe('skills', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('saves, sorts, edits and deletes', async () => {
    const b = await saveSkill({ ...draft, name: 'Write Emails' }, 1);
    await saveSkill({ ...draft, name: 'audit', manualOnly: true }, 2);
    expect((await listSkills()).map((s) => s.name)).toEqual(['audit', 'write-emails']);
    expect(b).toMatchObject({ enabled: true, files: [], createdAt: 1, updatedAt: 1 });

    await updateSkill(b.id, { enabled: false });
    const edited = await saveSkill({ ...b, instructions: 'New steps.' }, 5);
    expect(edited).toMatchObject({ enabled: false, createdAt: 1, updatedAt: 5 });
    expect(pickableSkills(await listSkills())).toEqual([]);

    await deleteSkill(b.id);
    expect((await listSkills()).map((s) => s.name)).toEqual(['audit']);
  });

  it('checks the fields', async () => {
    await expect(saveSkill({ ...draft, name: '!!' })).rejects.toThrow(/name/);
    await expect(saveSkill({ ...draft, name: 'x', description: ' ' })).rejects.toThrow(
      /description/,
    );
    await expect(saveSkill({ ...draft, name: 'x', instructions: '' })).rejects.toThrow(SkillError);
  });

  it('shares one set of names with shortcuts', async () => {
    await saveShortcut({ name: 'standup', prompt: 'Write it', mode: 'chat' });
    await expect(saveSkill({ ...draft, name: 'standup' })).rejects.toThrow(/already a shortcut/);
    await saveSkill({ ...draft, name: 'tone' });
    await expect(saveSkill({ ...draft, name: 'tone' })).rejects.toThrow(/already a skill/);
    await expect(saveShortcut({ name: 'tone', prompt: 'x', mode: 'chat' })).rejects.toThrow(
      ShortcutError,
    );
  });

  it('adds the starter skills once, as typed-only examples', async () => {
    await seedStarterSkills();
    const starters = await listSkills();
    expect(starters.length).toBeGreaterThanOrEqual(2);
    expect(starters.every((s) => s.manualOnly && s.enabled)).toBe(true);
    expect(starters.some((s) => s.files.length > 0)).toBe(true);
    const [first] = starters;
    if (first) await deleteSkill(first.id);
    await seedStarterSkills();
    expect(await listSkills()).toHaveLength(starters.length - 1);
  });
});
