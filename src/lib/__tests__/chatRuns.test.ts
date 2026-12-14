import { describe, expect, it, vi } from 'vitest';

const stream = vi.fn();
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  sendMessageStream: (...args: unknown[]) => stream(...args),
}));

import * as chatRuns from '../chatRuns';

type Callbacks = { onError: (msg: string) => void };

/** Send *text* in *id* and have the stream fail before anything arrives. */
async function failedSend(id: string, text: string): Promise<void> {
  stream.mockImplementationOnce(async (_m: string, _s: string, cb: Callbacks) => cb.onError('boom'));
  chatRuns.send(id, text, text);
  await vi.waitFor(() => expect(chatRuns.getRun(id).isLoading).toBe(false));
}

describe('releaseIfSettledBefore', () => {
  it('keeps the message and the error of a run that failed', async () => {
    await failedSend('s-failed', 'hello');

    chatRuns.releaseIfSettledBefore('s-failed', Date.now() + 1, []);

    const run = chatRuns.getRun('s-failed');
    expect(run.error).toBe('boom');
    expect(run.pending.map((m) => m.content)).toEqual(['hello']);
  });

  it('drops the failed message once the history holds it, keeping the error', async () => {
    await failedSend('s-saved', 'hello');

    chatRuns.releaseIfSettledBefore('s-saved', Date.now() + 1, [
      { role: 'assistant', content: 'earlier' },
      { role: 'user', content: 'hello' },
    ]);

    const run = chatRuns.getRun('s-saved');
    expect(run.error).toBe('boom');
    expect(run.pending).toEqual([]);
  });

  it('forgets a run that finished without an error', async () => {
    stream.mockImplementationOnce(async () => undefined);
    chatRuns.send('s-ok', 'hello', 'hello');
    await vi.waitFor(() => expect(chatRuns.getRun('s-ok').isLoading).toBe(false));

    chatRuns.releaseIfSettledBefore('s-ok', Date.now() + 1, []);

    expect(chatRuns.getRun('s-ok').pending).toEqual([]);
  });
});

describe('the project a chat was started in', () => {
  const sentProject = () => (stream.mock.calls.at(-1)?.[4] as { projectId: string | null }).projectId;

  async function sendIn(id: string): Promise<void> {
    stream.mockImplementationOnce(async () => undefined);
    chatRuns.send(id, 'hello', 'hello');
    await vi.waitFor(() => expect(chatRuns.getRun(id).isLoading).toBe(false));
  }

  it('is sent with the chat until the chat is moved', async () => {
    chatRuns.setSessionProject('p-moved', 'project-a');
    await sendIn('p-moved');
    expect(sentProject()).toBe('project-a');

    chatRuns.setSessionProject('p-moved', null);
    await sendIn('p-moved');
    expect(sentProject()).toBeNull();
  });

  it('is no longer sent once the project is deleted', async () => {
    chatRuns.setSessionProject('p-deleted', 'project-b');
    chatRuns.dropProject('project-b');
    await sendIn('p-deleted');
    expect(sentProject()).toBeNull();
  });
});

describe('a reply with reasoning', () => {
  type StreamCallbacks = {
    onReasoning: (text: string) => void;
    onToken: (text: string) => void;
    onReset: (answer: string, reasoning: string) => void;
    onDone: (data: Record<string, unknown>) => void;
  };

  it('keeps the reasoning out of the answer, live and once done', async () => {
    let live = { content: '', reasoning: '' };
    stream.mockImplementationOnce(async (_s: string, _m: string, cb: StreamCallbacks) => {
      cb.onReasoning('The user ');
      cb.onReasoning('greets.');
      cb.onToken('Thinking');
      cb.onReset('', 'The user greets. Thinking');
      cb.onToken('¡Hola!');
      const run = chatRuns.getRun('s-reason');
      live = { content: run.streamingContent, reasoning: run.streamingReasoning };
      cb.onDone({
        response: '¡Hola!',
        reasoning: 'The user greets. Thinking',
        reasoning_seconds: 1.5,
        tools_used: [],
        token_usage: null,
        total_tokens: 0,
        iteration_count: 1,
        elapsed_seconds: 2,
      });
    });
    chatRuns.send('s-reason', 'hola', 'hola');
    await vi.waitFor(() => expect(chatRuns.getRun('s-reason').isLoading).toBe(false));

    expect(live).toEqual({ content: '¡Hola!', reasoning: 'The user greets. Thinking' });
    const reply = chatRuns.getRun('s-reason').pending.at(-1);
    expect(reply).toMatchObject({ content: '¡Hola!', reasoning: 'The user greets. Thinking', reasoning_seconds: 1.5 });
    expect(chatRuns.getRun('s-reason').streamingReasoning).toBe('');
  });
});
