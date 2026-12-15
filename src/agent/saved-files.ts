// Pinned saved files as the model sees them: names and descriptions in the
// system prompt, and read_saved_file to load one when it is relevant. This
// mirrors skills, so the context only grows when a file is actually used.
import { fitAttachments, formatFile, formatSize } from '../files/attachments.ts';
import { loadFileContent, type SavedFile } from '../storage/files.ts';
import { defineTool, stringArg, ToolError, type Tool } from '../tools/types.ts';

export const READ_SAVED_FILE = 'read_saved_file';

export function pinnedFilesPrompt(files: SavedFile[]): string {
  if (files.length === 0) return '';
  return [
    'The user pinned these saved files so you can use them. When one is relevant to the request, call read_saved_file with its name to read it; do not read files you do not need.',
    ...files.map((f) => `- ${f.name} (${formatSize(f.size)}): ${f.description}`),
  ].join('\n');
}

export interface SavedFileResult {
  text: string;
  /** A data URL, for images when the model can see them. */
  image?: string;
  name: string;
}

/** Reads a pinned file for the model, cut to the file budget. */
export async function readSavedFile(
  files: SavedFile[],
  args: Record<string, unknown>,
  options: { vision: boolean; budgetChars: number },
): Promise<SavedFileResult> {
  const wanted = stringArg(args, 'name').trim();
  const file =
    files.find((f) => f.name === wanted) ??
    files.find((f) => f.name.toLowerCase() === wanted.toLowerCase());
  if (!file) {
    throw new ToolError(
      files.length
        ? `No pinned file is named "${wanted}". Pinned: ${files.map((f) => f.name).join(', ')}.`
        : 'The user has not pinned any files.',
    );
  }
  const content = await loadFileContent(file.id);
  if (!content) throw new ToolError(`${file.name} is no longer in the saved files.`);
  if (file.kind === 'image') {
    if (!options.vision || !content.dataUrl) {
      return {
        text: `${file.name} is an image, and this model can't see images.`,
        name: file.name,
      };
    }
    return { text: `Image: ${file.name}`, image: content.dataUrl, name: file.name };
  }
  const [fitted] = fitAttachments(
    [
      {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        size: file.size,
        kind: file.kind,
        text: content.text ?? '',
      },
    ],
    options.budgetChars,
  );
  return { text: fitted ? formatFile(fitted) : '', name: file.name };
}

/** read_saved_file as a tool, for agent runs. */
export function readSavedFileTool(
  files: SavedFile[],
  options: { vision: boolean; budgetChars: number },
): Tool<never> {
  return defineTool<Record<string, unknown>>({
    name: READ_SAVED_FILE,
    description:
      'Read one of the files the user pinned, by name (they are listed in the system prompt).',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The file name.' } },
      required: ['name'],
    },
    readOnly: true,
    run: async (args) => {
      const result = await readSavedFile(files, args, options);
      return {
        text: result.text,
        summary: result.name,
        ...(result.image ? { image: result.image } : {}),
      };
    },
  });
}
