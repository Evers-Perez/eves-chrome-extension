import { describe, expect, it } from 'vitest';
import {
  classifySkillPath,
  parseFrontMatter,
  parseSkillFile,
  serializeSkillFile,
  SkillFormatError,
  skillFromFiles,
} from '../../../src/skills/format.ts';

describe('skill files', () => {
  it('reads the header: plain, quoted and folded values', () => {
    expect(
      parseFrontMatter(
        [
          'name: expense-form',
          'description: "Fill in: the expense form"',
          "note: 'it''s fine'",
          'long: >',
          '  first line',
          '  second line',
          'other: x',
        ].join('\n'),
      ),
    ).toEqual({
      name: 'expense-form',
      description: 'Fill in: the expense form',
      note: "it's fine",
      long: 'first line second line',
      other: 'x',
    });
  });

  it('parses a SKILL.md written for another agent', () => {
    const skill = parseSkillFile(
      '﻿---\nname: Expense Form\ndescription: How to file expenses\ndisable-model-invocation: true\nallowed-tools: Bash\n---\n\n# Steps\n1. Open the form.\n',
    );
    expect(skill).toEqual({
      name: 'expense-form',
      description: 'How to file expenses',
      instructions: '# Steps\n1. Open the form.',
      manualOnly: true,
    });
  });

  it('explains what is missing', () => {
    expect(() => parseSkillFile('# No header')).toThrow(/header between --- lines/);
    expect(() => parseSkillFile('---\nname: x\n---\nBody')).toThrow(/no description/);
    expect(() => parseSkillFile('---\ndescription: d\n---\nBody')).toThrow(SkillFormatError);
    expect(parseSkillFile('---\ndescription: d\n---\nBody', 'From Folder').name).toBe(
      'from-folder',
    );
  });

  it('writes a file that reads back the same', () => {
    const skill = {
      name: 'tone',
      description: 'My tone: short, "plain" words',
      instructions: 'Write short sentences.',
      manualOnly: false,
    };
    const text = serializeSkillFile(skill);
    expect(text).toBe(
      '---\nname: tone\ndescription: "My tone: short, \\"plain\\" words"\n---\n\nWrite short sentences.\n',
    );
    expect(parseSkillFile(text)).toEqual(skill);
    expect(serializeSkillFile({ ...skill, manualOnly: true })).toContain(
      'disable-model-invocation: true',
    );
  });
});

describe('importing a skill folder', () => {
  const main = '---\nname: rates\ndescription: Look up our rates\n---\nUse reference/rates.csv.';

  it('keeps text reference files and leaves out scripts and binaries', () => {
    const { skill, skipped } = skillFromFiles([
      { path: 'rates/SKILL.md', content: main },
      { path: 'rates/reference/rates.csv', content: 'a,b\n1,2' },
      { path: 'rates/scripts/update.py', content: 'print(1)' },
      { path: 'rates/run.sh', content: 'rm -rf /' },
      { path: 'rates/logo.png', content: null },
      { path: 'rates/.DS_Store', content: null },
      { path: 'other/notes.md', content: 'not in the skill folder' },
    ]);
    expect(skill.name).toBe('rates');
    expect(skill.files).toEqual([{ path: 'reference/rates.csv', content: 'a,b\n1,2' }]);
    expect(skipped).toEqual([
      { path: 'scripts/update.py', reason: 'Eves does not run scripts' },
      { path: 'run.sh', reason: 'Eves does not run scripts' },
      { path: 'logo.png', reason: 'not a text file' },
    ]);
  });

  it('needs exactly one SKILL.md', () => {
    expect(() => skillFromFiles([{ path: 'a.md', content: 'x' }])).toThrow(/No SKILL\.md/);
    expect(() =>
      skillFromFiles([
        { path: 'a/SKILL.md', content: main },
        { path: 'b/SKILL.md', content: main },
      ]),
    ).toThrow(/more than one/);
  });

  it('classifies paths', () => {
    expect(classifySkillPath('reference/guide.md')).toBe('reference');
    expect(classifySkillPath('scripts/notes.md')).toBe('script');
    expect(classifySkillPath('tool.js')).toBe('script');
    expect(classifySkillPath('photo.jpg')).toBe('unsupported');
  });
});
