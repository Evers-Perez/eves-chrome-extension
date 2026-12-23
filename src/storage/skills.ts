// Skills: reusable instructions the user runs with "/name", or that the
// model loads by itself when one fits the task. Kept in local storage next to
// shortcuts, with which they share one set of names.
import { storage } from 'wxt/utils/storage';
import {
  MAX_DESCRIPTION,
  MAX_FILES_TOTAL,
  MAX_INSTRUCTIONS,
  toSkillName,
  type SkillDraft,
  type SkillFile,
} from '../skills/format.ts';
import { STARTER_SKILLS } from '../skills/starters.ts';
import { listShortcuts } from './shortcuts.ts';

export interface Skill extends SkillDraft {
  id: string;
  /** Disabled skills are kept but never offered. */
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

const skillsItem = storage.defineItem<Skill[]>('local:skills', { fallback: [] });
/** Set once the starter skills were added, so deleting them is final. */
const seededItem = storage.defineItem<boolean>('local:skillsSeeded', { fallback: false });

export class SkillError extends Error {}

export async function listSkills(): Promise<Skill[]> {
  return skillsItem.getValue();
}

export function watchSkills(callback: (list: Skill[]) => void): () => void {
  return skillsItem.watch((list) => {
    callback(list);
  });
}

/** Skills the model may pick by itself: enabled, and not "only when you type /name". */
export function pickableSkills(list: Skill[]): Skill[] {
  return list.filter((s) => s.enabled && !s.manualOnly);
}

/** Adds or replaces a skill. Throws a SkillError the user can act on. */
export async function saveSkill(
  input: Omit<SkillDraft, 'files'> & {
    files?: SkillFile[];
    id?: string;
    enabled?: boolean;
    createdAt?: number;
  },
  now = Date.now(),
): Promise<Skill> {
  const name = toSkillName(input.name);
  if (!name) throw new SkillError('Give the skill a name, like "expense-form".');
  const description = input.description.replace(/\s+/g, ' ').trim();
  if (!description) {
    throw new SkillError('Add a one-line description, so you and the model know when to use it.');
  }
  if (description.length > MAX_DESCRIPTION) {
    throw new SkillError(`Keep the description under ${String(MAX_DESCRIPTION)} characters.`);
  }
  const instructions = input.instructions.trim();
  if (!instructions) throw new SkillError('The skill needs instructions.');
  if (instructions.length > MAX_INSTRUCTIONS) {
    throw new SkillError(`Keep the instructions under ${String(MAX_INSTRUCTIONS / 1024)} KB.`);
  }
  const files = input.files ?? [];
  if (files.reduce((n, f) => n + f.content.length, 0) > MAX_FILES_TOTAL) {
    throw new SkillError(
      `Reference files can add up to ${String(MAX_FILES_TOTAL / 1024)} KB per skill.`,
    );
  }
  const [list, shortcuts] = await Promise.all([skillsItem.getValue(), listShortcuts()]);
  if (list.some((s) => s.name === name && s.id !== input.id)) {
    throw new SkillError(`There is already a skill named /${name}.`);
  }
  if (shortcuts.some((s) => s.name === name)) {
    throw new SkillError(`/${name} is already a shortcut. Skills and shortcuts share names.`);
  }
  const existing = input.id ? list.find((s) => s.id === input.id) : undefined;
  const skill: Skill = {
    id: input.id ?? crypto.randomUUID(),
    name,
    description,
    instructions,
    manualOnly: input.manualOnly,
    files,
    // The list's on/off switch owns this; an edit form opened earlier may be stale.
    enabled: existing?.enabled ?? input.enabled ?? true,
    createdAt: input.createdAt ?? existing?.createdAt ?? now,
    updatedAt: now,
  };
  const index = list.findIndex((s) => s.id === skill.id);
  const next = index === -1 ? [...list, skill] : list.with(index, skill);
  await skillsItem.setValue(next.sort((a, b) => a.name.localeCompare(b.name)));
  return skill;
}

export async function updateSkill(
  id: string,
  patch: Partial<Pick<Skill, 'enabled' | 'manualOnly'>>,
): Promise<void> {
  const list = await skillsItem.getValue();
  await skillsItem.setValue(list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
}

export async function deleteSkill(id: string): Promise<void> {
  const list = await skillsItem.getValue();
  await skillsItem.setValue(list.filter((s) => s.id !== id));
}

/** Adds the example skills once per install. Names already taken are skipped. */
export async function seedStarterSkills(now = Date.now()): Promise<void> {
  if (await seededItem.getValue()) return;
  await seededItem.setValue(true);
  for (const starter of STARTER_SKILLS) {
    try {
      await saveSkill(starter, now);
    } catch {
      // A shortcut or skill already has this name; leave it alone.
    }
  }
}
