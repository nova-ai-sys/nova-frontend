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
