// Skills as the model sees them: a short list of names and descriptions in
// the system prompt, and a load_skill tool that returns the full instructions
// (or a reference file) when one fits. Only names and descriptions are sent
// up front, so the context stays small however many skills there are.
import type { Skill } from '../storage/skills.ts';
import { defineTool, stringArg, ToolError, type Tool } from '../tools/types.ts';

export const LOAD_SKILL = 'load_skill';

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
