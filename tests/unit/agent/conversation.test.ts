import { describe, expect, it } from 'vitest';
import {
  applyEvent,
  runningIds,
  formatPageContext,
  isStreaming,
  startAssistantTurn,
  toModelMessages,
  type Turn,
} from '../../../src/agent/conversation.ts';

const user: Turn = { id: 'u1', role: 'user', text: 'Hi' };

describe('applyEvent', () => {
  it('accumulates reasoning and content, and times the thinking', () => {
    let turns: Turn[] = [user, startAssistantTurn('a1', 1000)];
    turns = applyEvent(turns, { type: 'chat.reasoning', id: 'a1', text: 'Let me ' }, 1100);
    turns = applyEvent(turns, { type: 'chat.reasoning', id: 'a1', text: 'see.' }, 1200);
    turns = applyEvent(turns, { type: 'chat.content', id: 'a1', text: 'Hello' }, 3000);
    turns = applyEvent(turns, { type: 'chat.content', id: 'a1', text: '!' }, 3500);
    turns = applyEvent(turns, { type: 'chat.done', id: 'a1', finishReason: 'stop' }, 4000);
    expect(turns[1]).toMatchObject({
      reasoning: 'Let me see.',
      content: 'Hello!',
      status: 'done',
      thinkingMs: 2000,
      finishReason: 'stop',
    });
    expect(isStreaming(turns)).toBe(false);
  });

  it('ignores events for other turns and for finished turns', () => {
    const turns: Turn[] = [{ ...startAssistantTurn('a1'), status: 'done' }];
    expect(applyEvent(turns, { type: 'chat.content', id: 'a1', text: 'x' })).toEqual(turns);
    expect(applyEvent(turns, { type: 'chat.content', id: 'other', text: 'x' })).toEqual(turns);
  });

  it('marks stopped and failed replies', () => {
    const turns: Turn[] = [startAssistantTurn('a1'), startAssistantTurn('a2')];
    const stopped = applyEvent(turns, {
      type: 'chat.error',
      id: 'a1',
      kind: 'aborted',
      message: 'stopped',
    });
    expect(stopped[0]).toMatchObject({ status: 'stopped' });
    const failed = applyEvent(stopped, {
      type: 'chat.error',
      id: 'a2',
      kind: 'server',
      message: 'boom',
    });
    expect(failed[1]).toMatchObject({ status: 'error', error: 'boom' });
  });

  it('lists replies still running, chat and agent alike, to resync', () => {
    const turns: Turn[] = [
      { id: 'u1', role: 'user', text: 'hi' },
      startAssistantTurn('chat'),
      { ...startAssistantTurn('agent'), steps: [] },
      { ...startAssistantTurn('done'), status: 'done' },
    ];
    expect(runningIds(turns)).toEqual(['chat', 'agent']);
  });
});

describe('toModelMessages', () => {
  it('includes page context and skips failed replies', () => {
    const turns: Turn[] = [
      {
        id: 'u1',
        role: 'user',
        text: 'Summarize',
        page: { title: 'A "quoted" title', url: 'https://x.test/', text: 'Body', truncated: true },
      },
      { ...startAssistantTurn('a1'), content: 'Summary', status: 'done' },
      { id: 'u2', role: 'user', text: 'More?' },
      { ...startAssistantTurn('a2'), content: 'partial', status: 'error', error: 'x' },
      { id: 'u3', role: 'user', text: 'Again' },
    ];
    const messages = toModelMessages(turns);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'user']);
    expect(messages[0]?.content).toBe(
      '<page title="A &quot;quoted&quot; title" url="https://x.test/" truncated="true">\nBody\n</page>\n\nSummarize',
    );
  });

  it('escapes markup in page attributes', () => {
    expect(formatPageContext({ title: '<x>&', url: 'u', text: 't', truncated: false })).toContain(
      'title="&lt;x>&amp;"',
    );
  });
});
