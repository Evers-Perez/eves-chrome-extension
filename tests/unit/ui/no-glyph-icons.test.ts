// Text characters used as icons look different in every system font. This test
// reads the source so that they do not come back.
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const GLYPHS = /[＋☰⚙←→↑↓■●▤▧✕✓▸▾◌]/gu;

// Files that still use the characters. Do not add to this list.
const PENDING = [
  // Header card
  'src/entrypoints/sidepanel/App.tsx',
  'src/entrypoints/sidepanel/PanelView.tsx',
  // Keep this line between the two blocks.
  // Panel icons card
  'src/entrypoints/sidepanel/Composer.tsx',
  'src/entrypoints/sidepanel/Message.tsx',
  'src/entrypoints/sidepanel/Attachments.tsx',
  'src/entrypoints/sidepanel/History.tsx',
  'src/ui/SavedFiles.tsx',
];

const ROOT = join(import.meta.dirname, '../../..');

/** Every use of a glyph under src/, by file. */
const found = new Map<string, string[]>();
for (const name of readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })) {
  if (!name.endsWith('.tsx')) continue;
  const file = `src/${name.split(sep).join('/')}`;
  const uses = readFileSync(join(ROOT, file), 'utf8')
    .split('\n')
    .flatMap((line, i) =>
      [...line.matchAll(GLYPHS)].map(([glyph]) => `${file}:${String(i + 1)} contains ${glyph}`),
    );
  if (uses.length > 0) found.set(file, uses);
}

// Adds nothing. It gives an empty PENDING an element type, or `tsc` rejects it.
PENDING.push(...([] as string[]));
const pending = new Set(PENDING);

describe('text characters as icons', () => {
  it('are in no component', () => {
    const uses = [...found].filter(([file]) => !pending.has(file)).flatMap(([, u]) => u);
    expect(uses, `Use an icon from src/ui/icons.tsx instead:\n${uses.join('\n')}\n`).toEqual([]);
  });

  it('are still in every pending file', () => {
    const clean = [...pending].filter((file) => !found.has(file));
    expect(clean, `Remove from PENDING, nothing left to replace: ${clean.join(', ')}`).toEqual([]);
  });
});
