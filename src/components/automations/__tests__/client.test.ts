import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getScheduledTasks: vi.fn(),
  createScheduledTask: vi.fn(),
  updateScheduledTask: vi.fn(),
}));

import { ApiError, createScheduledTask, getScheduledTasks, updateScheduledTask } from '@/lib/api';
import type { AutomationTemplate } from '@/lib/types';
import {
  listAutomations,
  listRuns,
  missingServices,
  requiredServices,
  runAutomationNow,
  runFailure,
  runOutcome,
  saveAutomation,
  setAutomationEnabled,
  type AutomationRun,
} from '../client';

const run = (patch: Partial<AutomationRun>): AutomationRun => ({
  id: 'r1',
  task_id: 't1',
  started_at: '2026-12-13T09:00:00Z',
  finished_at: null,
  duration_seconds: null,
  status: 'success',
  result_summary: null,
  error: null,
  tokens_used: null,
  ...patch,
});

const template = (requires: string | null): AutomationTemplate => ({
  id: 'x',
  name: 'X',
  prompt: 'p',
  schedule: { kind: 'daily', time: '08:00' },
  human: '',
  requires,
});

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('runFailure', () => {
  it.each([
    // No such route on an older API: FastAPI's bare 404, or a 405.
    [new ApiError(404, 'Not Found'), 'unsupported'],
    [new ApiError(404, ''), 'unsupported'],
    [new ApiError(405, 'Method Not Allowed'), 'unsupported'],
    [new ApiError(409, 'Already running'), 'running'],
    [new ApiError(404, 'Scheduled task not found'), 'gone'],
    [new ApiError(503, ''), 'offline'],
    [new TypeError('Failed to fetch'), 'offline'],
    [new ApiError(500, 'boom'), 'failed'],
    ['nope', 'failed'],
  ])('%o -> %s', (error, expected) => expect(runFailure(error)).toBe(expected));
});

describe('templates and services', () => {
  it('reads `requires` as one name or nothing', () => {
    expect(requiredServices(template('google'))).toEqual(['google']);
    expect(requiredServices(template(null))).toEqual([]);
    expect(requiredServices(template(''))).toEqual([]);
  });

  it('names the services that still need connecting', () => {
    const services = { connected: new Set(['microsoft']), labels: { google: 'Google', microsoft: 'Microsoft 365' } };
    expect(missingServices(template('google'), services)).toEqual(['Google']);
    expect(missingServices(template('microsoft'), services)).toEqual([]);
    expect(missingServices(template(null), services)).toEqual([]);
    expect(missingServices(template('dropbox'), services)).toEqual(['Dropbox']);
  });

  it('gives no hint when the connections are not known', () => {
    expect(missingServices(template('google'), { connected: null, labels: {} })).toEqual([]);
  });
});

describe('runOutcome', () => {
  it('prefers the API’s verdict and falls back to the status', () => {
    expect(runOutcome(run({ succeeded: true, status: 'whatever' }))).toBe(true);
    expect(runOutcome(run({ succeeded: false }))).toBe(false);
    expect(runOutcome(run({ status: 'success' }))).toBe(true);
    expect(runOutcome(run({ status: 'running', succeeded: null }))).toBeNull();
    expect(runOutcome(run({ status: 'error' }))).toBe(false);
    expect(runOutcome(run({ status: 'timeout' }))).toBe(false);
  });
});

describe('talking to the API', () => {
  it('lists the tasks', async () => {
    vi.mocked(getScheduledTasks).mockResolvedValue({ tasks: [{ id: 'a' }], count: 1 } as never);
    expect(await listAutomations('es')).toEqual([{ id: 'a' }]);
    expect(getScheduledTasks).toHaveBeenCalledWith('es');
  });

  it('creates with a schedule and a time zone, switched on, and never with cron', async () => {
    vi.mocked(createScheduledTask).mockResolvedValue({ id: 'new' } as never);
    await saveAutomation(null, { name: 'N', prompt: 'P', schedule: { kind: 'daily', time: '09:00' }, timezone: 'Europe/Madrid' }, 'en');
    expect(createScheduledTask).toHaveBeenCalledWith(
      {
        name: 'N',
        prompt: 'P',
        schedule: { kind: 'daily', time: '09:00' },
        timezone: 'Europe/Madrid',
        enabled: true,
      },
      'en',
    );
    expect(updateScheduledTask).not.toHaveBeenCalled();
  });

  it('updates an existing automation without touching whether it is on', async () => {
    vi.mocked(updateScheduledTask).mockResolvedValue({ id: 't1' } as never);
    await saveAutomation('t1', { name: 'N', prompt: 'P' }, 'es');
    expect(updateScheduledTask).toHaveBeenCalledWith('t1', { name: 'N', prompt: 'P' }, 'es');
    expect(createScheduledTask).not.toHaveBeenCalled();
  });

  it('switches an automation on and off', async () => {
    vi.mocked(updateScheduledTask).mockResolvedValue({ id: 't1', enabled: false } as never);
    await setAutomationEnabled('t1', false, 'en');
    expect(updateScheduledTask).toHaveBeenCalledWith('t1', { enabled: false }, 'en');
  });

  it('asks for a run now', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"started":true}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    await runAutomationNow('t 1');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/scheduler/tasks/t%201/run', { method: 'POST' });
  });

  it('reports "not available" when the API cannot run on demand', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"Not Found"}', { status: 404 })));
    const error = await runAutomationNow('t1').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(runFailure(error)).toBe('unsupported');
  });

  it('reports "already running" when the API says so', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"Already running"}', { status: 409 })));
    expect(runFailure(await runAutomationNow('t1').catch((err: unknown) => err))).toBe('running');
  });

  it('reads the history in the interface’s language', async () => {
    const executions = [run({ succeeded: false, failure_reason: 'NOVA se cerró.' })];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ executions, count: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await listRuns('t1', 'es', 5)).toEqual(executions);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/scheduler/tasks/t1/logs?limit=5&lang=es');
  });
});
