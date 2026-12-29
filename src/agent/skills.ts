// Skills as the model sees them: a short list of names and descriptions in
// the system prompt, and a load_skill tool that returns the full instructions
// (or a reference file) when one fits. Only names and descriptions are sent
// up front, so the context stays small however many skills there are.
// save_skill lets the model save a new skill the user asked for in chat.
import { saveSkill, SkillError, type Skill } from '../storage/skills.ts';
import { defineTool, stringArg, ToolError, type Tool } from '../tools/types.ts';

export const LOAD_SKILL = 'load_skill';
export const SAVE_SKILL = 'save_skill';

/** A skill the user chose with /name, as sent with their message. */
export interface InvokedSkill {
  name: string;
  instructions: string;
  /** Paths of its reference files, which load_skill can read. */
  files: string[];
}

export function invokedSkill(skill: Skill): InvokedSkill {
  return {
    name: skill.name,
    instructions: skill.instructions,
    files: skill.files.map((f) => f.path),
  };
}

function referenceLine(name: string, files: string[]): string {
  return files.length
    ? `\nReference files for this skill: ${files.join(', ')}. To read one, call ${LOAD_SKILL} with name "${name}" and file set to its path.`
    : '';
}

/** The block a user message carries when the user chose a skill. */
export function formatInvokedSkill(skill: InvokedSkill): string {
  return `The user chose the skill "${skill.name}" for this message. Follow its instructions.\n<skill name="${skill.name}">\n${skill.instructions}\n</skill>${referenceLine(skill.name, skill.files)}`;
}

/** Matches any block formatInvokedSkill writes, at the start of a message. */
const INVOKED_SKILL = (() => {
  const hole = '\u0000';
  // Made from a block with holes in it, so the two can't drift apart.
  const pattern = (files: string[]) =>
    formatInvokedSkill({ name: hole, instructions: hole, files })
      .replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
      .replaceAll(hole, '[\\s\\S]*?');
  return new RegExp(`^(?:${pattern([hole])}|${pattern([])})`);
})();

/** A user message's text without the block of the skill the user chose, if it has one. */
export function withoutInvokedSkill(text: string): string {
  return text.replace(INVOKED_SKILL, '');
}

/** The system prompt section listing skills the model may pick. */
export function skillsPrompt(skills: Skill[]): string {
  if (skills.length === 0) return '';
  return [
    'Skills are instructions the user saved for particular tasks. When one clearly fits the request, call load_skill with its name before you start, then follow it. Do not load skills that do not fit, and never more than you need.',
    ...skills.map((s) => `- ${s.name}: ${s.description}`),
  ].join('\n');
}

/** Runs load_skill against the enabled skills. */
export function loadSkill(
  skills: Skill[],
  args: Record<string, unknown>,
): { text: string; skill: string; summary: string } {
  const wanted = stringArg(args, 'name').trim().replace(/^\//, '').toLowerCase();
  const skill = skills.find((s) => s.name === wanted);
  if (!skill) {
    const names = skills.map((s) => s.name);
    throw new ToolError(
      names.length
        ? `There is no skill named "${wanted}". Skills: ${names.join(', ')}.`
        : 'There are no skills.',
    );
  }
  const path = typeof args.file === 'string' ? args.file.trim() : '';
  if (path) {
    const file = skill.files.find((f) => f.path === path);
    if (!file) {
      throw new ToolError(
        `The skill "${skill.name}" has no file "${path}". Files: ${skill.files.map((f) => f.path).join(', ') || 'none'}.`,
      );
    }
    return {
      text: `<skill_file skill="${skill.name}" path="${file.path}">\n${file.content}\n</skill_file>`,
      skill: skill.name,
      summary: `${skill.name}: ${file.path}`,
    };
  }
  return {
    text: `<skill name="${skill.name}">\n${skill.instructions}\n</skill>${referenceLine(
      skill.name,
      skill.files.map((f) => f.path),
    )}`,
    skill: skill.name,
    summary: skill.name,
  };
}

/** load_skill as a tool, for agent runs. */
export function loadSkillTool(skills: Skill[]): Tool<never> {
  return defineTool<Record<string, unknown>>({
    name: LOAD_SKILL,
    description:
      'Load the full instructions of a skill by name, or one of its reference files (give file). Skills are listed in the system prompt.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The skill name.' },
        file: { type: 'string', description: 'Optional: path of a reference file.' },
      },
      required: ['name'],
    },
    readOnly: true,
    // Instructions only: nothing runs, and permissions don't change.
    run: (args) => {
      const result = loadSkill(skills, args);
      return Promise.resolve({ text: result.text, summary: result.summary });
    },
  });
}

/**
 * Whether the user wrote about skills, so save_skill is worth offering. Give
 * it only what the user typed, not pages, files or a skill they chose.
 */
export function mentionsSkills(texts: string[]): boolean {
  return texts.some((t) => /\bskills?\b/i.test(t));
}

/**
 * Runs save_skill: adds a new skill, never replacing one. It is saved as
 * "only when I type it", so a page the model read can't make it run by itself.
 */
export async function saveSkillFromChat(
  args: Record<string, unknown>,
): Promise<{ text: string; skill: string }> {
  try {
    const skill = await saveSkill({
      name: stringArg(args, 'name'),
      description: stringArg(args, 'description'),
      instructions: stringArg(args, 'instructions'),
      manualOnly: true,
    });
    return {
      text: `Saved the skill /${skill.name}. The user runs it by typing /${skill.name} followed by their request. It runs only when they type it; they can edit it or let you use it by yourself in Settings, under Skills.`,
      skill: skill.name,
    };
  } catch (err) {
    if (err instanceof SkillError) throw new ToolError(err.message);
    throw err;
  }
}

/** save_skill as a tool. */
export function saveSkillTool(): Tool<never> {
  return defineTool<Record<string, unknown>>({
    name: SAVE_SKILL,
    description:
      'Save a new skill the user asked you to create, so they can run it by typing /name. Only call it when the user asks for a skill to be created or saved.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Short name in lower case with dashes, like "expense-form".',
        },
        description: {
          type: 'string',
          description: 'One line saying what the skill does and when to use it.',
        },
        instructions: {
          type: 'string',
          description: 'The full instructions to follow when the skill runs, in Markdown.',
        },
      },
      required: ['name', 'description', 'instructions'],
    },
    readOnly: false,
    run: async (args) => {
      const result = await saveSkillFromChat(args);
      return { text: result.text, summary: `/${result.skill}` };
    },
  });
}
