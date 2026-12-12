import { describe, expect, it } from 'vitest';
import {
  _startLogForTest,
  consoleEntries,
  networkEntries,
  recordEvent,
} from '../../../src/browser/devtools-log.ts';

describe('recordEvent', () => {
  it('ignores tabs that are not being collected', () => {
    recordEvent(99, 'Runtime.consoleAPICalled', { type: 'log', args: [] });
    expect(consoleEntries(99)).toEqual([]);
  });

  it('records console calls, exceptions and log entries', () => {
    _startLogForTest(1);
    recordEvent(1, 'Runtime.consoleAPICalled', {
      type: 'warning',
      args: [
        { type: 'string', value: 'low stock' },
        { type: 'number', value: 3 },
      ],
      stackTrace: { callFrames: [{ url: 'https://a.test/app.js', lineNumber: 9 }] },
    });
    recordEvent(1, 'Runtime.exceptionThrown', {
      exceptionDetails: {
        text: 'Uncaught',
        exception: { type: 'object', description: 'TypeError: x is undefined' },
      },
    });
    recordEvent(1, 'Log.entryAdded', {
      entry: { level: 'error', text: 'Failed to load resource' },
    });
    expect(consoleEntries(1)).toMatchObject([
      { level: 'warn', text: 'low stock 3', url: 'https://a.test/app.js', line: 10 },
      { level: 'error', text: 'TypeError: x is undefined' },
      { level: 'error', text: 'Failed to load resource' },
    ]);
  });

  it('follows a request from start to response or failure', () => {
    _startLogForTest(2);
    recordEvent(2, 'Network.requestWillBeSent', {
      requestId: 'r1',
      type: 'Fetch',
      request: { method: 'POST', url: 'https://a.test/api/cart' },
    });
    recordEvent(2, 'Network.responseReceived', {
      requestId: 'r1',
      response: { status: 500, mimeType: 'application/json' },
    });
    recordEvent(2, 'Network.requestWillBeSent', {
      requestId: 'r2',
      request: { method: 'GET', url: 'https://a.test/img.png' },
    });
    recordEvent(2, 'Network.loadingFailed', { requestId: 'r2', errorText: 'net::ERR_BLOCKED' });
    expect(networkEntries(2)).toMatchObject([
      { method: 'POST', status: 500, type: 'Fetch' },
      { method: 'GET', failed: 'net::ERR_BLOCKED' },
    ]);
  });
});
