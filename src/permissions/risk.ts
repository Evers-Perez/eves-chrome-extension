// Flags actions that are costly or hard to undo, so they are confirmed even
// on sites where the agent may otherwise act freely. Heuristic by design: it
// looks at the label of the element being clicked, the field being typed
// into, and the page's address.

export interface ActionTarget {
  role: string;
  name: string;
  /** For inputs: the type attribute (password, email, ...). */
  inputType?: string;
}

export interface ActionInfo {
  tool: string;
  url: string;
  target?: ActionTarget;
  /** Text being typed. */
  text?: string;
}

const RISKY_LABELS: [RegExp, string][] = [
  [
    /\b(buy|purchase|place (your )?order|pay( now)?|check ?out|complete (order|purchase)|confirm (order|purchase|payment)|submit (order|payment)|book now|reserve now|donate)\b/i,
    'spends money',
  ],
  [/\b(subscribe|start (free )?trial|upgrade|renew)\b/i, 'may start a paid subscription'],
  [/\b(transfer|send money|withdraw|wire)\b/i, 'moves money'],
  [
    /\b(delete|remove|erase|discard|close (my )?account|deactivate|cancel (my )?(subscription|membership|order|account))\b/i,
    'deletes or cancels something',
  ],
  [/\b(send|publish|post|tweet|reply|share|submit)\b/i, 'sends or publishes something'],
  [/\b(sign (contract|agreement|document)|accept (terms|agreement|offer))\b/i, 'agrees to terms'],
];

const SENSITIVE_FIELDS =
  /\b(password|passcode|pin|card number|credit card|cvv|cvc|security code|expir|iban|routing|account number|ssn|social security|tax id)\b/i;

const PAYMENT_PATHS = /\/(checkout|payment|billing|pay|order\/confirm|cart\/confirm)\b/i;

/**
 * A short reason when the action is risky, or null. It completes a sentence
 * that starts with "This", under the action's own description.
 */
export function riskOf(action: ActionInfo): string | null {
  if (action.tool === 'upload_file') return 'sends a file to the site';
  const target = action.target;
  if (target && (action.tool === 'type' || action.tool === 'form_input')) {
    if (target.inputType === 'password' || SENSITIVE_FIELDS.test(target.name)) {
      return `enters sensitive information into ${target.name ? `"${target.name}"` : 'a password field'}`;
    }
  }
  if (target && (action.tool === 'click' || action.tool === 'key')) {
    for (const [pattern, what] of RISKY_LABELS) {
      if (pattern.test(target.name)) return what;
    }
  }
  if (action.tool === 'click' || action.tool === 'key') {
    try {
      if (PAYMENT_PATHS.test(new URL(action.url).pathname))
        return 'acts on a checkout or payment page';
    } catch {
      // Not a URL; nothing to add.
    }
  }
  return null;
}
