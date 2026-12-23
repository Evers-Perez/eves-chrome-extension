// What the settings page says when the bridge stops, from
// docs/design/copy-deck-panel.md. The errors are Chrome's own texts.
import { expect, it } from 'vitest';
import { explainDisconnect } from '../../../src/bridge/connection.ts';

it.each([
  [
    'Specified native messaging host not found.',
    'The bridge isn\'t installed. Run "eves-bridge install --extension-id abc", then restart the browser.',
  ],
  [
    'Access to the specified native messaging host is forbidden.',
    'The bridge is installed for a different extension id. Run "eves-bridge install --extension-id abc" again.',
  ],
  ['Native host has exited.', 'The bridge stopped. (Native host has exited.)'],
  [undefined, 'The bridge stopped.'],
])('explains %s', (error, text) => {
  expect(explainDisconnect(error, 'abc')).toBe(text);
});
