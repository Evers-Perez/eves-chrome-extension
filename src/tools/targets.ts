// Shared by the action tools: find where an element (by ref) or a screenshot
// coordinate is on screen, and wait for the page to settle afterwards.
import { browser } from 'wxt/browser';
import { waitForLoad } from '../browser/agent-tabs.ts';
import { scaledSize } from '../browser/capture.ts';
import {
  elementAtPoint,
  locateElement,
  viewportInfo,
  type ElementInfo,
  type PageFailure,
  type PageProblem,
} from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import type { ActionTarget } from '../permissions/risk.ts';
import { ToolError, type ToolContext } from './types.ts';

export interface Target {
  /** Viewport position in CSS pixels, as the debugger expects. */
  x: number;
  y: number;
  info: ElementInfo | null;
  /** How the target is described to the model, with the ref it needs for its next call. */
  label: string;
  /** How the target is described to the person, in prompts and step summaries. */
  shown: string;
}

export const TARGET_PROPERTIES = {
  ref: { type: 'string', description: 'Element ref from read_page or find, like "e12".' },
  coordinate: {
    type: 'array',
    items: { type: 'number' },
    description: '[x, y] in the last screenshot, when there is no ref.',
  },
};

function describe(info: ElementInfo | null): string {
  if (!info) return 'the page';
  return info.name ? `${info.role} "${info.name}"` : info.role;
}

/**
 * Plain words for the roles and tags a person knows. The page scripts fall
 * back to the tag when an element has no role, so both are here.
 */
export const ROLE_WORDS: ReadonlyMap<string, string> = new Map([
  ['textbox', 'text field'],
  ['searchbox', 'search field'],
  ['combobox', 'drop-down'],
  ['listbox', 'list'],
  ['spinbutton', 'number field'],
  ['radio', 'radio button'],
  ['button', 'button'],
  ['link', 'link'],
  ['checkbox', 'checkbox'],
  ['slider', 'slider'],
  ['a', 'link'],
  ['img', 'image'],
  ['select', 'drop-down'],
  ['textarea', 'text field'],
  // putFile's own role for a file input.
  ['file input', 'file field'],
]);

/** Plain words for the types of an <input>. Any other type is a text field. */
const INPUT_TYPE_WORDS: ReadonlyMap<string, string> = new Map([
  ['checkbox', 'checkbox'],
  ['radio', 'radio button'],
  ['button', 'button'],
  ['submit', 'button'],
  ['reset', 'button'],
  ['image', 'button'],
  ['file', 'file field'],
  ['password', 'password field'],
  ['search', 'search field'],
  ['number', 'number field'],
  ['range', 'slider'],
]);

/** Describes an element to the person: its name, or what kind of control it is. */
export function describeForPerson(
  info: Pick<ElementInfo, 'role' | 'name' | 'shownName' | 'inputType'> | null,
): string {
  if (!info) return 'the page';
  const name = info.shownName ?? info.name;
  if (name) return `"${name}"`;
  // The page scripts give an <input> of any type the role "textbox" or "input".
  const words =
    info.inputType && (info.role === 'textbox' || info.role === 'input')
      ? (INPUT_TYPE_WORDS.get(info.inputType) ?? 'text field')
      : ROLE_WORDS.get(info.role);
  return words ? `the ${words}` : 'an item with no name';
}

const PROBLEM_WORDS: Record<PageProblem, string> = {
  missing: "Eves couldn't find that on the page.",
  hidden: "That part of the page isn't visible.",
  'not-a-field': "That isn't a form field.",
};

/** The error to throw when a page script could not use an element. */
export function pageError(failure: PageFailure): ToolError {
  return new ToolError(failure.error, failure.problem && PROBLEM_WORDS[failure.problem]);
}

export function toActionTarget(target: Target): ActionTarget | undefined {
  if (!target.info) return undefined;
  return {
    role: target.info.role,
    name: target.info.name,
    ...(target.info.inputType ? { inputType: target.info.inputType } : {}),
  };
}

export async function resolveTarget(
  ctx: ToolContext,
  args: { ref?: unknown; coordinate?: unknown },
): Promise<Target> {
  const tabId = ctx.tabs.currentTabId;
  if (typeof args.ref === 'string' && args.ref.trim()) {
    const ref = args.ref.trim().replace(/^\[|\]$/g, '');
    const found = await runInTab(tabId, locateElement, [ref]);
    if (!found.ok) throw pageError(found);
    const { x, y, ok: _ok, inViewport: _v, ...info } = found;
    return { x, y, info, label: `[${ref}] ${describe(info)}`, shown: describeForPerson(info) };
  }
  if (Array.isArray(args.coordinate) && args.coordinate.length === 2) {
    const [sx, sy] = args.coordinate.map(Number);
    if (sx === undefined || sy === undefined || !Number.isFinite(sx) || !Number.isFinite(sy)) {
      throw new ToolError('"coordinate" must be two numbers, [x, y].');
    }
    // Screenshots are scaled; convert back to CSS pixels.
    const vp = await runInTab(tabId, viewportInfo, []);
    const shot = scaledSize(Math.round(vp.width * vp.dpr), Math.round(vp.height * vp.dpr));
    const scale = vp.width / shot.width;
    const x = Math.round(sx * scale);
    const y = Math.round(sy * scale);
    if (x < 0 || y < 0 || x > vp.width || y > vp.height) {
      throw new ToolError(
        `(${String(sx)}, ${String(sy)}) is outside the screenshot (${String(shot.width)}x${String(shot.height)}).`,
      );
    }
    const info = await runInTab(tabId, elementAtPoint, [x, y]);
    return {
      x,
      y,
      info,
      label: `${describe(info)} at (${String(sx)}, ${String(sy)})`,
      shown: describeForPerson(info),
    };
  }
  throw new ToolError('Give either "ref" (from read_page or find) or "coordinate" [x, y].');
}

/** Waits for any navigation an action started, then describes the page. */
export async function settle(ctx: ToolContext): Promise<string> {
  const tabId = ctx.tabs.currentTabId;
  await new Promise((r) => setTimeout(r, 400));
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (tab?.status === 'loading') await waitForLoad(tabId, ctx.signal);
  const now = await browser.tabs.get(tabId).catch(() => undefined);
  return now ? `Page: ${now.title ?? ''} (${now.url ?? ''})` : 'The tab was closed.';
}
