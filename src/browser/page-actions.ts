// Functions injected into pages (via chrome.scripting, in the extension's
// isolated world) to find elements by ref and change form fields. Each must
// be self-contained.

export interface ElementInfo {
  role: string;
  name: string;
  /** The name for the person, when it is not `name`. Empty when there is none to show. */
  shownName?: string;
  inputType?: string;
  tag: string;
}

/** Why a script could not use the element, when the person can be told. */
export type PageProblem = 'missing' | 'hidden' | 'not-a-field';

export interface PageFailure {
  ok: false;
  /** For the model. */
  error: string;
  problem?: PageProblem;
}

export type LocateResult =
  ({ ok: true; x: number; y: number; inViewport: boolean } & ElementInfo) | PageFailure;

export interface ViewportInfo {
  width: number;
  height: number;
  dpr: number;
}

/** Scrolls an element (by ref) into view and returns its centre. */
export function locateElement(ref: string): LocateResult {
  interface RefStore {
    byRef: Map<string, WeakRef<Element>>;
  }
  const store = (globalThis as unknown as { __evesRefs?: RefStore }).__evesRefs;
  const el = store?.byRef.get(ref)?.deref();
  if (!el?.isConnected) {
    return {
      ok: false,
      error: `No element ${ref} on the page now. The page may have changed; call read_page or find again.`,
      problem: 'missing',
    };
  }
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) {
    return { ok: false, error: `Element ${ref} is not visible.`, problem: 'hidden' };
  }
  const x = Math.round(Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1));
  const y = Math.round(Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1));
  const field =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? el
      : null;
  // A label's own words, without the text of controls nested inside it.
  const ownLabel = (label: HTMLLabelElement | undefined): string | null | undefined => {
    if (!label) return undefined;
    const copy = label.cloneNode(true) as HTMLElement;
    for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
    return copy.textContent;
  };
  const label =
    el.getAttribute('aria-label') ??
    ownLabel(field?.labels?.[0]) ??
    (field && 'placeholder' in field ? field.placeholder : '');
  // What is typed in a field is not its name. A button's value is the text on it.
  const isButton =
    el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type);
  const isEditor = (el as HTMLElement).isContentEditable && el.hasAttribute('contenteditable');
  const text = isButton ? el.value : isEditor ? '' : (el as HTMLElement).innerText || '';
  const title = el.getAttribute('title') ?? '';
  const firstOf = (names: string[]) =>
    names
      .find((s) => s.trim() !== '')
      ?.replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) ?? '';
  const name = firstOf([label, text, title]);
  // Only a button shows its value as its name. A menu's text is its options.
  const holdsValue = field !== null && !['button', 'submit', 'reset'].includes(field.type);
  const shownName = holdsValue ? firstOf([label, title]) : name;
  const tag = el.tagName.toLowerCase();
  const role =
    el.getAttribute('role') ??
    (tag === 'a'
      ? 'link'
      : tag === 'button'
        ? 'button'
        : tag === 'select'
          ? 'combobox'
          : tag === 'input' || tag === 'textarea'
            ? 'textbox'
            : tag);
  // What is actually under the centre point (an overlay may cover it).
  const top = document.elementFromPoint(x, y);
  const covered = top !== null && top !== el && !el.contains(top) && !top.contains(el);
  return {
    ok: true,
    x,
    y,
    inViewport: !covered,
    role,
    name,
    ...(shownName !== name ? { shownName } : {}),
    tag,
    ...(el instanceof HTMLInputElement ? { inputType: el.type } : {}),
  };
}

/** Describes the element at a point in the viewport (CSS pixels). */
export function elementAtPoint(x: number, y: number): ElementInfo | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  // An editable area can hold blocks that cannot be edited. Those are not part of what is typed.
  const isTyped = (el as HTMLElement).isContentEditable;
  const target =
    el.closest(
      `a, button, input, select, textarea, [role], label${isTyped ? ', [contenteditable]' : ''}`,
    ) ?? el;
  const tag = target.tagName.toLowerCase();
  // What is typed in an editable area is not its name. The text of a block in it can be.
  const isEditor =
    (target as HTMLElement).isContentEditable && target.hasAttribute('contenteditable');
  const named = (isEditor ? el : target) as HTMLElement;
  const text = isEditor && isTyped ? '' : named.innerText;
  // What is typed in a field is not its name. A button's value is the text on it.
  const isButton =
    target instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(target.type);
  const label = target.getAttribute('aria-label');
  const name = (
    isButton && !label?.trim()
      ? target.value
      : (label ?? (text || (target instanceof HTMLInputElement ? target.placeholder : '')))
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return {
    role: target.getAttribute('role') ?? tag,
    name,
    // A menu's text is its options.
    ...(target instanceof HTMLSelectElement && !target.hasAttribute('aria-label')
      ? { shownName: '' }
      : {}),
    tag,
    ...(target instanceof HTMLInputElement ? { inputType: target.type } : {}),
  };
}

export function viewportInfo(): ViewportInfo {
  return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio };
}

/** Focuses a field by ref, optionally clearing it, and describes it. */
export function focusElement(
  ref: string,
  clear: boolean,
): { ok: true; info: ElementInfo } | PageFailure {
  interface RefStore {
    byRef: Map<string, WeakRef<Element>>;
  }
  const store = (globalThis as unknown as { __evesRefs?: RefStore }).__evesRefs;
  const el = store?.byRef.get(ref)?.deref();
  if (!(el instanceof HTMLElement) || !el.isConnected) {
    return {
      ok: false,
      error: `No element ${ref} on the page now. Call read_page or find again.`,
      problem: 'missing',
    };
  }
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  el.focus();
  if (clear) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.select();
    } else if (el.isContentEditable) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
  // A label's own words, without the text of controls nested inside it.
  const ownLabel = (label: HTMLLabelElement | undefined): string | null | undefined => {
    if (!label) return undefined;
    const copy = label.cloneNode(true) as HTMLElement;
    for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
    return copy.textContent;
  };
  // What is typed in an editable area is not its name.
  const isEditor = el.isContentEditable && el.hasAttribute('contenteditable');
  const name = (
    el.getAttribute('aria-label') ??
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      ? (ownLabel(el.labels?.[0]) ?? el.placeholder)
      : isEditor
        ? ''
        : el.innerText)
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return {
    ok: true,
    info: {
      role:
        el.getAttribute('role') ?? (el.isContentEditable ? 'textbox' : el.tagName.toLowerCase()),
      name,
      // A menu's text is its options.
      ...(el instanceof HTMLSelectElement && !el.hasAttribute('aria-label')
        ? { shownName: (ownLabel(el.labels[0]) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) }
        : {}),
      tag: el.tagName.toLowerCase(),
      ...(el instanceof HTMLInputElement ? { inputType: el.type } : {}),
    },
  };
}

/** Describes the focused element, for the key tool. */
export function focusedElement(): ElementInfo | null {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  // A label's own words, without the text of controls nested inside it.
  const ownLabel = (label: HTMLLabelElement | undefined): string | null | undefined => {
    if (!label) return undefined;
    const copy = label.cloneNode(true) as HTMLElement;
    for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
    return copy.textContent;
  };
  // What is typed in an editable area is not its name.
  const isEditor = el.isContentEditable && el.hasAttribute('contenteditable');
  const name = (
    el.getAttribute('aria-label') ??
    (field ? (ownLabel(field.labels?.[0]) ?? field.placeholder) : isEditor ? '' : el.innerText)
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const tag = el.tagName.toLowerCase();
  return {
    role: el.getAttribute('role') ?? (field || el.isContentEditable ? 'textbox' : tag),
    name,
    // A menu's text is its options.
    ...(el instanceof HTMLSelectElement && !el.hasAttribute('aria-label')
      ? { shownName: (ownLabel(el.labels[0]) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) }
      : {}),
    tag,
    ...(el instanceof HTMLInputElement ? { inputType: el.type } : {}),
  };
}

/**
 * Sets a form field's value directly: text inputs, selects (by option text
 * or value), checkboxes and radios. Fires input and change events so the
 * page's scripts notice.
 */
export function setFormValue(
  ref: string,
  value: string | boolean,
  dryRun = false,
): { ok: true; info: ElementInfo; result: string } | PageFailure {
  interface RefStore {
    byRef: Map<string, WeakRef<Element>>;
  }
  const store = (globalThis as unknown as { __evesRefs?: RefStore }).__evesRefs;
  const el = store?.byRef.get(ref)?.deref();
  if (!el?.isConnected) {
    return {
      ok: false,
      error: `No element ${ref} on the page now. Call read_page or find again.`,
      problem: 'missing',
    };
  }
  const fire = () => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  // A label's own words, without the text of controls nested inside it.
  const ownLabel = (label: HTMLLabelElement | undefined): string | null | undefined => {
    if (!label) return undefined;
    const copy = label.cloneNode(true) as HTMLElement;
    for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
    return copy.textContent;
  };
  const label = (
    el.getAttribute('aria-label') ??
    (el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
      ? (ownLabel(el.labels?.[0]) ?? '')
      : '')
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const info = {
    role: el.getAttribute('role') ?? el.tagName.toLowerCase(),
    name: label,
    tag: el.tagName.toLowerCase(),
    ...(el instanceof HTMLInputElement ? { inputType: el.type } : {}),
  };
  const isField =
    el instanceof HTMLSelectElement ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement;
  if (!isField) {
    return {
      ok: false,
      error: `Element ${ref} is not a form field; use click or type instead.`,
      problem: 'not-a-field',
    };
  }
  if (dryRun) return { ok: true, info, result: 'unchanged' };

  if (el instanceof HTMLSelectElement) {
    const wanted = String(value).trim().toLowerCase();
    const option = [...el.options].find(
      (o) => o.value.toLowerCase() === wanted || o.text.trim().toLowerCase() === wanted,
    );
    if (!option) {
      const options = [...el.options].map((o) => o.text.trim()).slice(0, 20);
      return { ok: false, error: `No option "${String(value)}". Options: ${options.join(', ')}` };
    }
    el.value = option.value;
    fire();
    return { ok: true, info, result: `selected "${option.text.trim()}"` };
  }
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    const checked =
      typeof value === 'boolean' ? value : !/^(false|no|off|0|unchecked)$/i.test(value);
    if (el.checked !== checked) {
      el.click(); // fires the events a real click would
    }
    return { ok: true, info, result: el.checked ? 'checked' : 'unchecked' };
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    // Use the native setter so frameworks that track the value see the change.
    const proto =
      el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, String(value));
    fire();
    return { ok: true, info, result: 'set' };
  }
  return {
    ok: false,
    error: `Element ${ref} is not a form field; use click or type instead.`,
    problem: 'not-a-field',
  };
}

/**
 * Puts a file into a file input (by ref), or drops it on a drop zone. The
 * file's bytes arrive base64-encoded.
 */
export function putFile(
  ref: string,
  name: string,
  mimeType: string,
  base64: string,
  dryRun: boolean,
): { ok: true; info: ElementInfo; how: 'input' | 'drop' } | PageFailure {
  interface RefStore {
    byRef: Map<string, WeakRef<Element>>;
  }
  const store = (globalThis as unknown as { __evesRefs?: RefStore }).__evesRefs;
  const el = store?.byRef.get(ref)?.deref();
  if (!el?.isConnected) {
    return {
      ok: false,
      error: `No element ${ref} on the page now. Call read_page or find again.`,
      problem: 'missing',
    };
  }
  const input = el instanceof HTMLInputElement ? el : el.querySelector('input[type=file]');
  const fileInput = input instanceof HTMLInputElement && input.type === 'file' ? input : null;
  // A label's own words, without the text of controls nested inside it.
  const ownLabel = (label: HTMLLabelElement | undefined): string | null | undefined => {
    if (!label) return undefined;
    const copy = label.cloneNode(true) as HTMLElement;
    for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
    return copy.textContent;
  };
  // What is typed in an editable area is not its name.
  const isEditor = (el as HTMLElement).isContentEditable && el.hasAttribute('contenteditable');
  const label = (
    el.getAttribute('aria-label') ??
    ownLabel(fileInput?.labels?.[0]) ??
    (isEditor ? '' : (el as HTMLElement).innerText)
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const info: ElementInfo = {
    role: fileInput ? 'file input' : (el.getAttribute('role') ?? el.tagName.toLowerCase()),
    name: label,
    tag: el.tagName.toLowerCase(),
  };
  if (dryRun) return { ok: true, info, how: fileInput ? 'input' : 'drop' };

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const file = new File([bytes], name, { type: mimeType });
  const transfer = new DataTransfer();
  transfer.items.add(file);

  if (fileInput) {
    fileInput.files = transfer.files;
    fileInput.dispatchEvent(new Event('input', { bubbles: true }));
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, info, how: 'input' };
  }
  for (const type of ['dragenter', 'dragover', 'drop']) {
    el.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
  }
  return { ok: true, info, how: 'drop' };
}
