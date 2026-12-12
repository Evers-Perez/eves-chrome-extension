// Code passed to worker.evaluate() / page.evaluate() runs inside the
// extension, where `chrome` is the extension API.
declare const chrome: typeof import('wxt/browser').browser;
