import { describe, expect, it } from 'vitest';
import { resolveModes } from '../../../src/browser/agent-runner.ts';
import { DEFAULT_SETTINGS } from '../../../src/storage/settings.ts';

const agent = DEFAULT_SETTINGS.agent;
const caps = (vision: boolean, tools: boolean) => ({ vision, tools, thinking: false });

describe('resolveModes', () => {
  it('follows the model capabilities in auto mode', () => {
    expect(resolveModes(agent, caps(true, true))).toEqual({ vision: true, toolMode: 'native' });
    expect(resolveModes(agent, caps(false, false))).toEqual({ vision: false, toolMode: 'text' });
  });

  it('assumes native tools and no images when the server cannot say', () => {
    expect(resolveModes(agent, null)).toEqual({ vision: false, toolMode: 'native' });
  });

  it('lets settings override detection', () => {
    expect(resolveModes({ ...agent, vision: 'on', toolMode: 'text' }, caps(false, true))).toEqual({
      vision: true,
      toolMode: 'text',
    });
    expect(resolveModes({ ...agent, vision: 'off' }, caps(true, true)).vision).toBe(false);
  });
});
