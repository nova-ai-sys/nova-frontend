import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearProviderCredentials,
  createScheduledTask,
  errorMessage,
  getConnections,
  getGitHubDeviceStatus,
  getScheduledTasks,
  getTaskExecutionLogs,
  isUnavailable,
  parseAutomation,
  saveProviderCredentials,
} from '../api';

const answer = (status: number, body: unknown) =>
  vi.fn().mockImplementation(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

const failure = async (work: () => Promise<unknown>): Promise<ApiError> => {
  const error = await work().catch((err: unknown) => err);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

afterEach(() => vi.unstubAllGlobals());

describe('errors from the API', () => {
  it('carries the status and the API’s own sentence', async () => {
    vi.stubGlobal('fetch', answer(503, { detail: 'Scheduler unavailable' }));
    const error = await failure(() => getScheduledTasks());
    expect(error.status).toBe(503);
    expect(errorMessage(error, 'fallback')).toBe('Scheduler unavailable');
    expect(isUnavailable(error)).toBe(true);
  });

  it('throws the same kind of error from the connection calls', async () => {
    vi.stubGlobal('fetch', answer(404, { detail: 'Unknown provider: x' }));
    const error = await failure(() => saveProviderCredentials('x', { client_id: 'a', client_secret: 'b' }));
    expect(error.status).toBe(404);
    expect(error.message).toBe('Unknown provider: x');
  });

  it('reads a validation error, one sentence per field', async () => {
    vi.stubGlobal(
      'fetch',
      answer(422, { detail: [{ loc: ['body', 'schedule'], msg: 'Value error, a weekly schedule needs at least one day' }] }),
    );
    const error = await failure(() => createScheduledTask({ name: 'N', prompt: 'P', schedule: { kind: 'weekly' } }));
    expect(error.message).toBe('a weekly schedule needs at least one day');
  });

  it('keeps the machine-readable reason of a refusal', async () => {
    vi.stubGlobal('fetch', answer(422, { detail: 'I could not tell when this should run.', code: 'no_schedule' }));
    const error = await failure(() => parseAutomation('purple', 'Europe/Madrid', 'en'));
    expect(error.code).toBe('no_schedule');
    expect(error.message).toBe('I could not tell when this should run.');
  });

  it('has nothing to say, and no code, when the body is not JSON', async () => {
    vi.stubGlobal('fetch', answer(502, '<html>Bad Gateway</html>'));
    const error = await failure(() => getConnections());
    expect(error.status).toBe(502);
    expect(error.code).toBeUndefined();
    expect(errorMessage(error, 'fallback')).toBe('fallback');
  });
});

describe('requests', () => {
  it('sends the language with a sentence to parse, and to the lists that describe things in words', async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal('fetch', fetchMock);
    await parseAutomation('every day at 9', 'Europe/Madrid', 'es');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      text: 'every day at 9',
      timezone: 'Europe/Madrid',
      lang: 'es',
    });
    await getScheduledTasks('es');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/scheduler/tasks?lang=es');
    await getTaskExecutionLogs('t 1', { limit: 5, lang: 'es' });
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/scheduler/tasks/t%201/logs?limit=5&lang=es');
  });

  it('forgets a provider’s own app with DELETE', async () => {
    const fetchMock = answer(200, { provider: 'google', deleted: true, connections_dropped: 1 });
    vi.stubGlobal('fetch', fetchMock);
    expect(await clearProviderCredentials('google')).toEqual({ provider: 'google', deleted: true, connections_dropped: 1 });
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/connections/google/credentials', { method: 'DELETE' });
  });

  it('returns the device sign-in status together with its reason', async () => {
    vi.stubGlobal('fetch', answer(200, { status: 'expired', error: 'internal error' }));
    expect(await getGitHubDeviceStatus()).toEqual({ status: 'expired', error: 'internal error' });
  });
});
