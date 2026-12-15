// The skill file format, shared with skills written for other agents: a
// Markdown file (SKILL.md) with a front matter header for the name and
// description, then the instructions. Reference files sit next to it.
//
//   ---
//   name: expense-form
//   description: How to fill in our expense form
//   disable-model-invocation: true
//   ---
//   Instructions in Markdown...

export const SKILL_FILE = 'SKILL.md';
export const MAX_DESCRIPTION = 1024;
export const MAX_INSTRUCTIONS = 64 * 1024;
/** Reference files: each at most this, and all of them together at most MAX_FILES_TOTAL. */
export const MAX_FILE_CHARS = 128 * 1024;
export const MAX_FILES_TOTAL = 256 * 1024;

export interface SkillFile {
  /** Path inside the skill folder, like "reference/rates.md". */
  path: string;
  content: string;
}

export interface SkillDraft {
  name: string;
  description: string;
  instructions: string;
  /** Only when the user types /name; the model never picks it. */
  manualOnly: boolean;
  files: SkillFile[];
}

export class SkillFormatError extends Error {}

/** "Expense Form!" → "expense-form": lower-case letters, digits and dashes. */
export function toSkillName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^\//, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

/**
 * Reads the simple YAML used in skill headers: `key: value` lines, quoted
 * values, and `>` or `|` blocks continued on indented lines.
 */
export function parseFrontMatter(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  const lines = header.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i] ?? '');
    if (!match) continue;
    const key = (match[1] ?? '').toLowerCase();
    let value = match[2] ?? '';
    if (/^[>|][+-]?$/.test(value.trim())) {
      const folded = value.trim().startsWith('>');
      const block: string[] = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1] ?? '')) {
        block.push((lines[++i] ?? '').trim());
      }
      value = folded ? block.join(' ').replace(/\s+/g, ' ') : block.join('\n');
      out[key] = value.trim();
    } else {
      out[key] = unquote(value);
    }
  }
  return out;
}

function isTrue(value: string | undefined): boolean {
  return value !== undefined && /^(true|yes|on)$/i.test(value.trim());
}

/** Parses a SKILL.md. Throws a SkillFormatError the user can act on. */
export function parseSkillFile(text: string, fallbackName = ''): Omit<SkillDraft, 'files'> {
  const source = text.replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) {
    throw new SkillFormatError(
      'The skill file needs a header between --- lines with a name and a description.',
    );
  }
  const meta = parseFrontMatter(match[1] ?? '');
  const name = toSkillName(meta.name ?? fallbackName);
  if (!name) throw new SkillFormatError('The skill header has no name.');
  const description = (meta.description ?? '').trim();
  if (!description) throw new SkillFormatError(`The skill "${name}" has no description.`);
  const instructions = source.slice(match[0].length).trim();
  if (!instructions) throw new SkillFormatError(`The skill "${name}" has no instructions.`);
  return {
    name,
    description: description.slice(0, MAX_DESCRIPTION),
    instructions,
    manualOnly: isTrue(meta['disable-model-invocation']),
  };
}

function quoteIfNeeded(value: string): string {
  return /^[\w .,()/&'-]*$/.test(value) && !/^\s|\s$/.test(value) && value !== ''
    ? value
    : JSON.stringify(value);
}

/** Writes a SKILL.md that parseSkillFile reads back. */
export function serializeSkillFile(skill: Omit<SkillDraft, 'files'>): string {
  const header = [
    `name: ${skill.name}`,
    `description: ${quoteIfNeeded(skill.description.replace(/\s+/g, ' ').trim())}`,
    ...(skill.manualOnly ? ['disable-model-invocation: true'] : []),
  ];
  return `---\n${header.join('\n')}\n---\n\n${skill.instructions.trim()}\n`;
}

/** Paths a skill folder may hold as reference files: text, and no scripts. */
const REFERENCE_EXTENSIONS = new Set([
  'md',
  'markdown',
  'txt',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'xml',
  'html',
  'htm',
]);

export type FileVerdict = 'reference' | 'script' | 'unsupported';

export function classifySkillPath(path: string): FileVerdict {
  const lower = path.toLowerCase();
  const ext = /\.([a-z0-9]+)$/.exec(lower)?.[1] ?? '';
  if (/(^|\/)scripts?\//.test(lower)) return 'script';
  if (REFERENCE_EXTENSIONS.has(ext)) return 'reference';
  if (/^(sh|bash|zsh|ps1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|php|exe|dll|so|dylib|bin|jar)$/.test(ext)) {
    return 'script';
  }
  return 'unsupported';
}

export interface ImportedSkill {
  skill: SkillDraft;
  /** Files left out, with why, to show before the user adds the skill. */
  skipped: { path: string; reason: string }[];
}

/**
 * Builds a skill from the files of a folder or zip: one SKILL.md (at the top
 * or in one folder) plus the text files beside it. Scripts are left out:
 * Eves never runs them.
 */
export function skillFromFiles(files: { path: string; content: string | null }[]): ImportedSkill {
  const normalized = files.map((f) => ({
    ...f,
    path: f.path.replace(/\\/g, '/').replace(/^\/+/, ''),
  }));
  const candidates = normalized
    .filter((f) => /(^|\/)skill\.md$/i.test(f.path))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length);
  const main = candidates[0];
  if (main?.content == null) {
    throw new SkillFormatError(
      `No ${SKILL_FILE} found. A skill is a folder with a ${SKILL_FILE} in it.`,
    );
  }
  if (
    candidates.length > 1 &&
    candidates[1]?.path.split('/').length === main.path.split('/').length
  ) {
    throw new SkillFormatError(`Found more than one ${SKILL_FILE}. Import one skill at a time.`);
  }
  const root = main.path.slice(0, main.path.length - SKILL_FILE.length);
  const folderName = root.replace(/\/$/, '').split('/').pop() ?? '';
  const parsed = parseSkillFile(main.content, folderName);
  if (parsed.instructions.length > MAX_INSTRUCTIONS) {
    throw new SkillFormatError(
      `The instructions are longer than ${String(MAX_INSTRUCTIONS / 1024)} KB.`,
    );
  }

  const kept: SkillFile[] = [];
  const skipped: ImportedSkill['skipped'] = [];
  let total = 0;
  for (const f of normalized) {
    if (f === main || !f.path.startsWith(root) || f.path.endsWith('/')) continue;
    const path = f.path.slice(root.length);
    if (/(^|\/)\.[^/]*$/.test(path)) continue; // .DS_Store and other hidden files
    const verdict = classifySkillPath(path);
    if (verdict === 'script') {
      skipped.push({ path, reason: 'Eves does not run scripts' });
    } else if (verdict === 'unsupported' || f.content === null) {
      skipped.push({ path, reason: 'not a text file' });
    } else if (f.content.length > MAX_FILE_CHARS) {
      skipped.push({ path, reason: `larger than ${String(MAX_FILE_CHARS / 1024)} KB` });
    } else if (total + f.content.length > MAX_FILES_TOTAL) {
      skipped.push({ path, reason: 'over the size limit for one skill' });
    } else {
      total += f.content.length;
      kept.push({ path, content: f.content });
    }
  }
  kept.sort((a, b) => a.path.localeCompare(b.path));
  return { skill: { ...parsed, files: kept }, skipped };
}
