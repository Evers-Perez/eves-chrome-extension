// Turns key names the model writes ("Enter", "Control+a", "Shift+Tab") into
// DevTools Protocol key events.
import { ToolError } from '../tools/types.ts';

export interface KeyEvent {
  key: string;
  code: string;
  keyCode: number;
  text?: string;
  /** Bitmask: Alt 1, Control 2, Meta 4, Shift 8. */
  modifiers: number;
  /** Editing commands, used for shortcuts like select-all that differ per OS. */
  commands?: string[];
}

const NAMED: Record<string, { key: string; code: string; keyCode: number; text?: string }> = {
  enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  return: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  home: { key: 'Home', code: 'Home', keyCode: 36 },
  end: { key: 'End', code: 'End', keyCode: 35 },
  pageup: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  pagedown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
};

const MODIFIERS: Record<string, number> = {
  alt: 1,
  option: 1,
  control: 2,
  ctrl: 2,
  meta: 4,
  cmd: 4,
  command: 4,
  shift: 8,
};

const SHORTCUT_COMMANDS: Record<string, string> = {
  a: 'selectAll',
  c: 'copy',
  x: 'cut',
  v: 'paste',
  z: 'undo',
};

/** Parses one chord like "Control+Shift+t" or "Enter". */
export function parseChord(chord: string): KeyEvent {
  const parts = chord.split('+').map((p) => p.trim());
  const last = parts.pop();
  if (!last) throw new ToolError(`"${chord}" is not a key.`);
  let modifiers = 0;
  for (const p of parts) {
    const bit = MODIFIERS[p.toLowerCase()];
    if (bit === undefined) throw new ToolError(`"${p}" is not a modifier key.`);
    modifiers |= bit;
  }

  const named = NAMED[last.toLowerCase()];
  if (named) return { ...named, modifiers };

  const fn = /^f([1-9]|1[0-2])$/i.exec(last);
  if (fn) {
    const n = Number(fn[1]);
    return { key: `F${String(n)}`, code: `F${String(n)}`, keyCode: 111 + n, modifiers };
  }

  if (last.length === 1) {
    const char = last;
    const upper = char.toUpperCase();
    const isLetter = /[a-z]/i.test(char);
    const isDigit = /[0-9]/.test(char);
    const event: KeyEvent = {
      key: modifiers & 8 && isLetter ? upper : char,
      code: isLetter ? `Key${upper}` : isDigit ? `Digit${char}` : '',
      keyCode: isLetter || isDigit ? upper.charCodeAt(0) : 0,
      modifiers,
    };
    const command = SHORTCUT_COMMANDS[char.toLowerCase()];
    // Control/Meta shortcuts run as editing commands; plain keys type text.
    if (modifiers & 6) {
      if (command && !(modifiers & 9)) event.commands = [command];
    } else {
      event.text = event.key;
    }
    return event;
  }
  throw new ToolError(
    `"${last}" is not a key name. Use names like Enter, Tab, Escape, ArrowDown, a.`,
  );
}

/** Parses a space-separated sequence: "Tab Tab Enter". */
export function parseKeys(keys: string): KeyEvent[] {
  const chords = keys.trim().split(/\s+/).filter(Boolean);
  if (chords.length === 0) throw new ToolError('"keys" is empty.');
  if (chords.length > 20) throw new ToolError('Send at most 20 keys at once.');
  return chords.map(parseChord);
}
