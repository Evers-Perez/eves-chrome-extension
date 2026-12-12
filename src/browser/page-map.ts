// Builds a compact, labelled outline of a page for the model: interactive
// elements get a ref like "e12" that later tools use to point at them.
//
// buildPageMap runs inside the page (via chrome.scripting, in the extension's
// isolated world), so it must not reference anything outside its own body.
// Refs live in that isolated world, not in the DOM, so pages cannot see or
// forge them, and they stay stable across calls while the page is loaded.

export type PageMapFilter = 'interactive' | 'all';

export interface PageMapOptions {
  filter: PageMapFilter;
  maxChars: number;
}

export interface PageMapResult {
  title: string;
  url: string;
  lines: string[];
  truncated: boolean;
  viewport: { width: number; height: number; scrollY: number; pageHeight: number };
}

export function buildPageMap(options: PageMapOptions): PageMapResult {
  interface RefStore {
    next: number;
    byElement: WeakMap<Element, string>;
    byRef: Map<string, WeakRef<Element>>;
  }
  const g = globalThis as unknown as { __evesRefs?: RefStore };
  g.__evesRefs ??= { next: 1, byElement: new WeakMap(), byRef: new Map() };
  const store = g.__evesRefs;

  const refFor = (el: Element): string => {
    let ref = store.byElement.get(el);
    if (!ref) {
      ref = `e${String(store.next++)}`;
      store.byElement.set(el, ref);
      store.byRef.set(ref, new WeakRef(el));
    }
    return ref;
  };

  const squash = (s: string, max: number): string => {
    const t = s.replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  };
  const quote = (s: string) => JSON.stringify(s);

  const INTERACTIVE = new Set([
    'button',
    'link',
    'textbox',
    'searchbox',
    'combobox',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'slider',
    'spinbutton',
    'listbox',
    'treeitem',
  ]);
  const TEXT_BLOCKS = new Set([
    'P',
    'LI',
    'TD',
    'TH',
    'DD',
    'DT',
    'BLOCKQUOTE',
    'PRE',
    'FIGCAPTION',
    'CAPTION',
    'LEGEND',
  ]);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'HEAD', 'IFRAME']);

  function roleOf(el: Element): string | null {
    const explicit = el.getAttribute('role')?.split(/\s+/)[0];
    if (explicit) return explicit;
    const tag = el.tagName;
    if (tag === 'A' && el.hasAttribute('href')) return 'link';
    if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
    if (tag === 'SELECT') return (el as HTMLSelectElement).multiple ? 'listbox' : 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'INPUT') {
      const type = (el as HTMLInputElement).type;
      if (type === 'hidden') return null;
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'search') return 'searchbox';
      return 'textbox';
    }
    if (/^H[1-6]$/.test(tag)) return 'heading';
    if (tag === 'IMG') return 'img';
    if ((el as HTMLElement).isContentEditable && el.getAttribute('contenteditable') !== null) {
      return 'textbox';
    }
    return null;
  }

  function nameOf(el: Element): string {
    const aria = el.getAttribute('aria-label');
    if (aria?.trim()) return aria;
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
      if (text.trim()) return text;
    }
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) {
      // The label's own words, without the text of controls nested inside it.
      const first = el.labels?.[0];
      let label = '';
      if (first) {
        const copy = first.cloneNode(true) as HTMLElement;
        for (const c of copy.querySelectorAll('input, select, textarea, button')) c.remove();
        label = copy.textContent;
      }
      if (label.trim()) return label;
      if ('placeholder' in el && el.placeholder) return el.placeholder;
      if (el instanceof HTMLInputElement && ['submit', 'button', 'reset'].includes(el.type)) {
        return el.value;
      }
    }
    if (el instanceof HTMLImageElement) return el.alt;
    const title = el.getAttribute('title');
    const text = (el as HTMLElement).innerText;
    if (text.trim()) return text;
    if (title) return title;
    const img = el.querySelector('img[alt]');
    return img?.getAttribute('alt') ?? '';
  }

  function hidden(el: Element): boolean {
    const style = getComputedStyle(el);
    return style.display === 'none' || style.visibility === 'hidden' || el.hasAttribute('hidden');
  }

  function describe(el: Element, role: string): string {
    const parts = [`[${refFor(el)}] ${role}`];
    const name = squash(nameOf(el), 80);
    if (name) parts.push(quote(name));
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        parts.push(el.checked ? 'checked' : 'unchecked');
      } else if (el instanceof HTMLInputElement && el.type === 'password') {
        if (el.value) parts.push('value=(hidden)');
      } else if (el.value) {
        parts.push(`value=${quote(squash(el.value, 60))}`);
      }
    }
    if (el instanceof HTMLSelectElement) {
      const selected = el.selectedOptions[0]?.text;
      if (selected) parts.push(`selected=${quote(squash(selected, 40))}`);
      const options = [...el.options].slice(0, 8).map((o) => squash(o.text, 24));
      parts.push(`options=[${options.map(quote).join(', ')}${el.options.length > 8 ? ', …' : ''}]`);
    }
    if (el instanceof HTMLAnchorElement && el.href && !el.href.startsWith('javascript:')) {
      const href = el.href.startsWith(location.origin)
        ? el.href.slice(location.origin.length)
        : el.href;
      parts.push(`href=${squash(href, 80)}`);
    }
    if (el.getAttribute('aria-expanded'))
      parts.push(`expanded=${el.getAttribute('aria-expanded') ?? ''}`);
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
      parts.push('disabled');
    }
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) parts.push('(off-screen)');
    return parts.join(' ');
  }

  const lines: string[] = [];
  let chars = 0;
  let truncated = false;
  const push = (line: string): boolean => {
    if (chars + line.length + 1 > options.maxChars) {
      truncated = true;
      return false;
    }
    lines.push(line);
    chars += line.length + 1;
    return true;
  };

  let visited = 0;
  const walk = (el: Element, insideText: boolean): boolean => {
    if (++visited > 20000) {
      truncated = true;
      return false;
    }
    if (SKIP.has(el.tagName.toUpperCase()) || hidden(el)) return true;
    const role = roleOf(el);
    let emittedText = insideText;

    if (role && INTERACTIVE.has(role)) {
      if (!push(describe(el, role))) return false;
    } else if (role === 'heading') {
      const level = /^H(\d)$/.exec(el.tagName)?.[1] ?? el.getAttribute('aria-level') ?? '';
      const text = squash((el as HTMLElement).innerText, 120);
      if (text && !push(`heading${level ? ` ${level}` : ''} ${quote(text)}`)) return false;
      emittedText = true;
    } else if (options.filter === 'all') {
      if (role === 'img') {
        const alt = squash((el as HTMLImageElement).alt, 80);
        if (alt && !push(`img ${quote(alt)}`)) return false;
      } else if (!insideText && TEXT_BLOCKS.has(el.tagName)) {
        const text = squash((el as HTMLElement).innerText, 300);
        if (text && !push(`text ${quote(text)}`)) return false;
        emittedText = true;
      }
    }
    for (const child of el.children) {
      if (!walk(child, emittedText)) return false;
    }
    return true;
  };
  walk(document.body, false);

  // Text the outline missed (plain divs) still matters for "all".
  if (options.filter === 'all' && lines.length === 0) {
    push(`text ${quote(squash(document.body.innerText, options.maxChars - 10))}`);
  }

  return {
    title: document.title,
    url: location.href,
    lines,
    truncated,
    viewport: {
      width: innerWidth,
      height: innerHeight,
      scrollY: Math.round(scrollY),
      pageHeight: document.documentElement.scrollHeight,
    },
  };
}

/** Formats a page map as the text the model reads. */
export function formatPageMap(map: PageMapResult): string {
  const header = [
    `Page: ${map.title || '(untitled)'}`,
    `URL: ${map.url}`,
    `Viewport ${String(map.viewport.width)}x${String(map.viewport.height)}, scrolled to ${String(map.viewport.scrollY)} of ${String(map.viewport.pageHeight)}`,
  ];
  const body = map.lines.length > 0 ? map.lines.join('\n') : '(no elements found)';
  const note = map.truncated ? '\n[Outline cut to fit. Use find to locate specific elements.]' : '';
  return `${header.join('\n')}\n\n${body}${note}`;
}

/** Ranks outline lines by how many of the query's words they contain. */
export function searchLines(lines: string[], query: string, limit = 15): string[] {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1);
  if (words.length === 0) return [];
  return lines
    .map((line, index) => {
      const lower = line.toLowerCase();
      const score = words.reduce((n, w) => n + (lower.includes(w) ? 1 : 0), 0);
      // Elements with a ref are what the model can act on; rank them first.
      return { line, index, score: score + (score > 0 && line.startsWith('[') ? 0.5 : 0) };
    })
    .filter((r) => r.score >= 1)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.line);
}
