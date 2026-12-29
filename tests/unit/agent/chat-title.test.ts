import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askChatTitle, cleanChatTitle } from '../../../src/agent/chat-title.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

describe('cleaning the title a model replied with', () => {
  it.each([
    ['a plain title', 'Stale PR comments', 'Stale PR comments'],
    ['quotes and a full stop', '"Stale PR comments."', 'Stale PR comments'],
    ['a full stop after the quotes', '“Stale PR comments”.', 'Stale PR comments'],
    ['single quotes', "'Stale PR comments'", 'Stale PR comments'],
    ['quotes of other languages', '„Alte PR-Kommentare“', 'Alte PR-Kommentare'],
    ['quotes around one word', 'Reviews of "Dune"', 'Reviews of Dune'],
    ['bold text', '**Stale PR comments**', 'Stale PR comments'],
    ['bold text in quotes', '"**Stale PR comments.**"', 'Stale PR comments'],
    ['a heading', '## Stale PR comments', 'Stale PR comments'],
    ['a list item', '- Stale PR comments', 'Stale PR comments'],
    ['code marks', '`Stale PR comments`', 'Stale PR comments'],
    ['underscores', '__Stale PR comments__', 'Stale PR comments'],
    ['a small first letter', 'stale PR comments', 'Stale PR comments'],
    ['a small first letter with an accent', 'état des commandes', 'État des commandes'],
    ['extra spaces', '  Stale \t PR   comments ', 'Stale PR comments'],
    ['punctuation of other languages', '古いPRへのコメント。', '古いPRへのコメント'],
    ['several marks at the end', 'Stale PR comments…!', 'Stale PR comments'],
  ])('handles %s', (_name, raw, title) => {
    expect(cleanChatTitle(raw)).toBe(title);
  });

  it.each([
    ['an apostrophe', "Tom's order"],
    ['an underscore inside a name', 'Rename user_id column'],
    ['a hash that is no heading', '#42 and C# errors'],
    ['brackets', 'Flights to Lisbon (May)'],
  ])('keeps %s', (_name, title) => {
    expect(cleanChatTitle(title)).toBe(title);
  });

  it('leaves out what the model was thinking', () => {
    expect(cleanChatTitle('<think>They want PRs.</think>\n\nStale PR comments')).toBe(
      'Stale PR comments',
    );
    // Some servers put the opening tag in the prompt, so only the closing one comes back.
    expect(cleanChatTitle('A short one.\n</think>\nStale PR comments')).toBe('Stale PR comments');
    expect(cleanChatTitle('<think>They want PRs')).toBeNull();
  });

  it('takes the first line that has text', () => {
    expect(cleanChatTitle('\n\nStale PR comments\nThis title says what it is about.')).toBe(
      'Stale PR comments',
    );
    expect(cleanChatTitle('```\nStale PR comments\n```')).toBe('Stale PR comments');
  });

  it.each([
    ['nothing', ''],
    ['only spaces', ' \n '],
    ['only marks', '"**…**"'],
    ['more than 40 characters', 'Internationalisation questionnaire answers'],
    ['more than 6 words', 'All of the old PR comments I'],
    ['a sentence', 'The user wants to comment on every pull request that has waited a week.'],
  ])('takes %s for no title', (_name, raw) => {
    expect(cleanChatTitle(raw)).toBeNull();
  });

  it('takes 40 characters and 6 words for a title', () => {
    const longest = 'Old and stale pull request notifications';
    expect(longest).toHaveLength(40);
    expect(longest.split(' ')).toHaveLength(6);
    expect(cleanChatTitle(longest)).toBe(longest);
  });
});

describe('asking the model for a title', () => {
  let llm: MockLlmServer;
  beforeEach(async () => {
    llm = await startMockLlmServer();
  });
  afterEach(async () => {
    await llm.close();
  });

  const ask = (firstMessage: string, signal = new AbortController().signal) =>
    askChatTitle({
      server: { baseUrl: llm.url, apiKey: '' },
      model: 'mock-text',
      firstMessage,
      signal,
    });

  it('returns the cleaned title', async () => {
    llm.setTitleReply({ content: '"stale PR comments."' });
    expect(await ask('Comment on my old PRs')).toBe('Stale PR comments');
  });

  it('sends an instruction and the message, and asks for a short reply without thinking', async () => {
    await ask('Comment on my old PRs');
    const [request, ...more] = llm.titleRequests;
    expect(more).toEqual([]);
    expect(request?.body).toEqual({
      model: 'mock-text',
      messages: [
        { role: 'system', content: expect.stringContaining('2 to 5 words') as string },
        { role: 'user', content: 'Comment on my old PRs' },
      ],
      max_tokens: 60,
      reasoning_effort: 'none',
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  it('sends the first 2,000 characters of a long message', async () => {
    await ask(`${'a'.repeat(2000)}b`);
    expect(llm.titleRequests[0]?.body).toMatchObject({
      messages: [{ role: 'system' }, { role: 'user', content: 'a'.repeat(2000) }],
    });
  });

  it('asks nothing when the message has no text', async () => {
    llm.setTitleReply({ content: 'Empty message' });
    expect(await ask('')).toBeNull();
    expect(llm.titleRequests).toEqual([]);
  });

  it('gives no title when the server fails', async () => {
    llm.setTitleReply({ error: { status: 500, body: 'out of memory' } });
    expect(await ask('Comment on my old PRs')).toBeNull();
    expect(llm.titleRequests).toHaveLength(1);
  });

  it('gives no title when the server cannot be reached', async () => {
    const closed = await startMockLlmServer();
    await closed.close();
    expect(
      await askChatTitle({
        server: { baseUrl: closed.url, apiKey: '' },
        model: 'mock-text',
        firstMessage: 'Comment on my old PRs',
        signal: new AbortController().signal,
      }),
    ).toBeNull();
  });

  it('gives no title when the reply was cut off', async () => {
    llm.setTitleReply({ content: 'Stale PR', finishReason: 'length' });
    expect(await ask('Comment on my old PRs')).toBeNull();
  });

  it('gives up when it is stopped', async () => {
    llm.setTitleReply({ content: 'Stale PR comments', chunkDelayMs: 60_000 });
    const stop = new AbortController();
    const title = ask('Comment on my old PRs', stop.signal);
    await vi.waitFor(() => {
      expect(llm.titleRequests).toHaveLength(1);
    });
    stop.abort();
    expect(await title).toBeNull();
    await vi.waitFor(() => {
      expect(llm.titleRequests[0]?.canceled).toBe(true);
    });
  });
});
