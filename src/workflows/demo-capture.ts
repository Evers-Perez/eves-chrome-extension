// Injected into the tab being recorded (isolated world). Reports what the user
// does as demo steps. Must be self-contained; installs itself once per page.
export function captureDemo(messageType: string): void {
  const flag = '__evesDemoCapture';
  const g = globalThis as unknown as Record<string, boolean | undefined>;
  if (g[flag]) return;
  g[flag] = true;

  const squash = (text: string | null | undefined) =>
    (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);

  // A label's own words, without the text of controls nested inside it.
  const labelText = (label: HTMLLabelElement | undefined) => {
    if (!label) return '';
    const copy = label.cloneNode(true) as HTMLElement;
    for (const control of copy.querySelectorAll('input, select, textarea, button')) {
      control.remove();
    }
    return squash(copy.textContent);
  };

  const describe = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    const field =
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
        ? el
        : null;
    // What is typed in an editable area is not its name.
    const isEditor = (el as HTMLElement).isContentEditable && el.hasAttribute('contenteditable');
    const name =
      squash(el.getAttribute('aria-label')) ||
      labelText(field?.labels?.[0]) ||
      squash(field && 'placeholder' in field ? field.placeholder : '') ||
      squash(isEditor ? '' : (el as HTMLElement).innerText) ||
      squash(el.getAttribute('title')) ||
      squash(el.getAttribute('alt'));
    let role = el.getAttribute('role') ?? '';
    if (!role) {
      if (tag === 'a') role = 'link';
      else if (
        tag === 'button' ||
        (el instanceof HTMLInputElement && ['submit', 'button'].includes(el.type))
      )
        role = 'button';
      else if (tag === 'select') role = 'combobox';
      else if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio'))
        role = el.type;
      else if (field || (el as HTMLElement).isContentEditable) role = 'textbox';
      else role = tag;
    }
    return { role, name };
  };

  const send = (step: Record<string, unknown>) => {
    void chrome.runtime.sendMessage({ type: messageType, step }).catch(() => undefined);
  };

  const isTextField = (el: Element) =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement &&
      !['checkbox', 'radio', 'submit', 'button', 'file', 'range', 'color'].includes(el.type)) ||
    (el as HTMLElement).isContentEditable;

  document.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const el =
        e.target.closest(
          'a, button, [role=button], [role=link], [role=tab], [role=menuitem], input, select, label, summary',
        ) ?? e.target;
      // Focusing a field or toggling a box is recorded by its change instead.
      if (isTextField(el) || el instanceof HTMLSelectElement || el instanceof HTMLLabelElement)
        return;
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return;
      send({ kind: 'click', target: describe(el) });
    },
    true,
  );

  document.addEventListener(
    'change',
    (e) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const el = e.target;
      if (el instanceof HTMLSelectElement) {
        send({
          kind: 'select',
          target: describe(el),
          value: squash(el.selectedOptions[0]?.text ?? el.value),
        });
      } else if (
        el instanceof HTMLInputElement &&
        (el.type === 'checkbox' || el.type === 'radio')
      ) {
        send({ kind: 'check', target: describe(el), checked: el.checked });
      } else if (el instanceof HTMLInputElement && el.type === 'password') {
        send({ kind: 'type', target: describe(el), value: '', secret: true });
      } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        send({ kind: 'type', target: describe(el), value: el.value.slice(0, 500) });
      }
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || e.key !== 'Enter' || !(e.target instanceof Element)) return;
      const el = e.target;
      if (el instanceof HTMLTextAreaElement) return;
      // The value typed so far, since change may not fire before submitting.
      if (el instanceof HTMLInputElement && isTextField(el)) {
        send(
          el.type === 'password'
            ? { kind: 'type', target: describe(el), value: '', secret: true }
            : { kind: 'type', target: describe(el), value: el.value.slice(0, 500) },
        );
      }
      send({ kind: 'key', key: 'Enter', target: describe(el) });
    },
    true,
  );
}
