import { useEffect, useId, useRef, useState } from 'react';
import {
  classifySkillPath,
  serializeSkillFile,
  SKILL_FILE,
  SkillFormatError,
  skillFromFiles,
  type ImportedSkill,
  type SkillDraft,
  type SkillFile,
} from '../../skills/format.ts';
import { readZip, writeZip, ZipError } from '../../skills/zip.ts';
import {
  deleteSkill,
  listSkills,
  saveSkill,
  SkillError,
  updateSkill,
  watchSkills,
  type Skill,
} from '../../storage/skills.ts';

const EMPTY: SkillDraft = {
  name: '',
  description: '',
  instructions: '',
  manualOnly: false,
  files: [],
};

/**
 * Why saving or importing failed. The skill and zip errors are written for the
 * person; anything else is wrapped.
 */
function errorText(err: unknown, doing: 'save' | 'import'): string {
  if (err instanceof SkillError || err instanceof SkillFormatError || err instanceof ZipError) {
    return err.message;
  }
  const detail = err instanceof Error ? err.message : String(err);
  return `Eves couldn't ${doing} the skill. Try again. (${detail})`;
}

/** Reads text, or null for files that are not UTF-8 text. */
function decodeText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Builds a skill from a zip, a SKILL.md, or the files of a chosen folder. */
async function importFiles(files: File[]): Promise<ImportedSkill> {
  const [first] = files;
  if (files.length === 1 && first && /\.zip$/i.test(first.name)) {
    const entries = await readZip(new Uint8Array(await first.arrayBuffer()));
    return skillFromFiles(entries.map((e) => ({ path: e.path, content: decodeText(e.data) })));
  }
  if (files.length === 1 && first && /\.md$/i.test(first.name)) {
    return skillFromFiles([{ path: SKILL_FILE, content: await first.text() }]);
  }
  return skillFromFiles(
    await Promise.all(
      files.map(async (f) => ({
        path: f.webkitRelativePath || f.name,
        // Only read what could be kept; scripts and binaries are listed, not read.
        content:
          classifySkillPath(f.webkitRelativePath || f.name) === 'reference' ||
          /skill\.md$/i.test(f.name)
            ? decodeText(new Uint8Array(await f.arrayBuffer()))
            : null,
      })),
    ),
  );
}

function exportSkill(skill: Skill) {
  const encoder = new TextEncoder();
  const zip = writeZip([
    { path: `${skill.name}/${SKILL_FILE}`, data: encoder.encode(serializeSkillFile(skill)) },
    ...skill.files.map((f) => ({
      path: `${skill.name}/${f.path}`,
      data: encoder.encode(f.content),
    })),
  ]);
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${skill.name}.zip`;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

function SkillForm(props: {
  initial: SkillDraft & { id?: string };
  submitLabel: string;
  onDone: () => void;
  /** For imported skills: what was left out, shown above the form. */
  skipped?: ImportedSkill['skipped'];
}) {
  const [draft, setDraft] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = { name: useId(), description: useId(), instructions: useId(), files: useId() };
  const set = (patch: Partial<SkillDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
  };

  async function save() {
    try {
      await saveSkill(draft);
      props.onDone();
    } catch (err) {
      setError(errorText(err, 'save'));
    }
  }

  async function addFiles(list: File[]) {
    const added: SkillFile[] = [];
    for (const f of list) {
      const content = decodeText(new Uint8Array(await f.arrayBuffer()));
      if (content === null || classifySkillPath(f.name) !== 'reference') {
        setError(`A skill can't use ${f.name}. Add a text file, such as Markdown, CSV or JSON.`);
        continue;
      }
      added.push({ path: `reference/${f.name}`, content });
    }
    const paths = new Set(added.map((f) => f.path));
    set({ files: [...draft.files.filter((f) => !paths.has(f.path)), ...added] });
  }

  return (
    <fieldset className="shortcut skill-form">
      <legend className="sr-only">{draft.name ? `Skill /${draft.name}` : 'New skill'}</legend>
      {props.skipped && props.skipped.length > 0 && (
        <div className="notice small">
          <p>Left out of this skill:</p>
          <ul>
            {props.skipped.map((s) => (
              <li key={s.path}>
                <code>{s.path}</code>: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="row two">
        <div className="field">
          <label htmlFor={ids.name}>Skill name</label>
          <input
            id={ids.name}
            placeholder="expense-form"
            value={draft.name}
            onChange={(e) => {
              set({ name: e.target.value });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={ids.description}>Description</label>
          <input
            id={ids.description}
            placeholder="How to fill in our expense form"
            value={draft.description}
            onChange={(e) => {
              set({ description: e.target.value });
            }}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={ids.instructions}>Instructions</label>
        <textarea
          id={ids.instructions}
          rows={8}
          placeholder="What to do, step by step, in Markdown"
          value={draft.instructions}
          onChange={(e) => {
            set({ instructions: e.target.value });
          }}
        />
      </div>
      <div className="field">
        <span id={ids.files} className="label">
          Reference files
        </span>
        {draft.files.length === 0 ? (
          <p className="muted small">
            None. The model reads a reference file only when it needs it.
          </p>
        ) : (
          <ul className="site-list" aria-labelledby={ids.files}>
            {draft.files.map((f) => (
              <li key={f.path}>
                <details className="site-name" open={props.skipped !== undefined}>
                  <summary>
                    {f.path} <span className="muted small">({f.content.length} characters)</span>
                  </summary>
                  <pre className="skill-preview">{f.content}</pre>
                </details>
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Remove ${f.path}`}
                  onClick={() => {
                    set({ files: draft.files.filter((x) => x !== f) });
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="add-files" onClick={() => fileInput.current?.click()}>
          Add reference files
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          aria-label="Reference files to add"
          accept=".md,.markdown,.txt,.csv,.tsv,.json,.yaml,.yml,.xml,.html"
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = '';
            void addFiles(list);
          }}
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.manualOnly}
          onChange={(e) => {
            set({ manualOnly: e.target.checked });
          }}
        />
        <span>Only when you type /name</span>
      </label>
      <div className="row">
        <button type="button" className="primary" onClick={() => void save()}>
          {props.submitLabel}
        </button>
        <button type="button" className="ghost" onClick={props.onDone}>
          Cancel
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function Skills() {
  const [list, setList] = useState<Skill[] | null>(null);
  // Which skill is open for editing: an id, "new", or an imported skill.
  const [editing, setEditing] = useState<string | null>(null);
  const [imported, setImported] = useState<ImportedSkill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listSkills().then(setList);
    return watchSkills(setList);
  }, []);
  useEffect(() => {
    // React has no prop for these; they make the input pick a folder.
    folderInput.current?.setAttribute('webkitdirectory', '');
    folderInput.current?.setAttribute('directory', '');
  }, []);
  if (!list) return null;

  async function onImport(files: File[]) {
    setError(null);
    if (files.length === 0) return;
    try {
      setImported(await importFiles(files));
      setEditing('import');
    } catch (err) {
      setError(errorText(err, 'import'));
    }
  }

  const close = () => {
    setEditing(null);
    setImported(null);
  };

  return (
    <>
      {list.length > 0 && (
        <ul className="skill-list" aria-label="Skills">
          {list.map((s) =>
            editing === s.id ? (
              <li key={s.id}>
                <SkillForm initial={s} submitLabel="Save" onDone={close} />
              </li>
            ) : (
              <li key={s.id} className={s.enabled ? undefined : 'off'}>
                <div className="skill-info">
                  <span className="skill-name">/{s.name}</span>
                  <span className="muted small">{s.description}</span>
                  <span className="muted small">
                    {s.manualOnly ? 'Only when you type /name' : 'You or the model can use it'}
                    {s.files.length > 0
                      ? ` · ${String(s.files.length)} reference ${s.files.length === 1 ? 'file' : 'files'}`
                      : ''}
                  </span>
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    aria-label={`Turn on /${s.name}`}
                    checked={s.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      // Show the change at once; the storage watcher confirms it.
                      setList(
                        (cur) => cur?.map((x) => (x.id === s.id ? { ...x, enabled } : x)) ?? cur,
                      );
                      void updateSkill(s.id, { enabled });
                    }}
                  />
                  <span>On</span>
                </label>
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Edit /${s.name}`}
                  onClick={() => {
                    setImported(null);
                    setEditing(s.id);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Export /${s.name}`}
                  onClick={() => {
                    exportSkill(s);
                  }}
                >
                  Export
                </button>
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Delete /${s.name}`}
                  onClick={() => void deleteSkill(s.id)}
                >
                  Delete
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      {editing === 'new' && <SkillForm initial={EMPTY} submitLabel="Add skill" onDone={close} />}
      {editing === 'import' && imported && (
        <section className="skill-import" aria-label="Review the imported skill">
          <p className="notice small">
            This skill comes from someone else, so read its instructions and files before you add
            it. Eves never runs its scripts, and it can&apos;t change your site permissions or skip
            approvals.
          </p>
          <SkillForm
            initial={imported.skill}
            skipped={imported.skipped}
            submitLabel="Add skill"
            onDone={close}
          />
        </section>
      )}

      {editing === null && (
        <div className="row">
          <button
            type="button"
            onClick={() => {
              setEditing('new');
            }}
          >
            New skill
          </button>
          <button
            type="button"
            className="ghost"
            title={`Import a zip or ${SKILL_FILE}`}
            onClick={() => zipInput.current?.click()}
          >
            Import file
          </button>
          <button type="button" className="ghost" onClick={() => folderInput.current?.click()}>
            Import folder
          </button>
          <input
            ref={zipInput}
            type="file"
            hidden
            accept=".zip,.md"
            aria-label="Skill zip or SKILL.md to import"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void onImport(files);
            }}
          />
          <input
            ref={folderInput}
            type="file"
            hidden
            aria-label="Skill folder to import"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void onImport(files);
            }}
          />
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
