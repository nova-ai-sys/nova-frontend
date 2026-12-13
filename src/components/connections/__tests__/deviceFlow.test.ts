import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGitHubDeviceStatus, startGitHubDeviceFlow } from '@/lib/api';
import { DeviceFlow, type DeviceFlowState } from '../deviceFlow';

vi.mock('@/lib/api', () => ({
  startGitHubDeviceFlow: vi.fn(),
  getGitHubDeviceStatus: vi.fn(),
}));

const start = vi.mocked(startGitHubDeviceFlow);
const status = vi.mocked(getGitHubDeviceStatus);

const CODE = {
  user_code: 'WDJB-MJHT',
  verification_uri: 'https://github.com/login/device',
  expires_in: 900,
  interval: 5,
};

function setup() {
  const states: DeviceFlowState[] = [];
  const flow = new DeviceFlow((state) => states.push(state));
  const last = () => states[states.length - 1];
  return { flow, states, last };
}

beforeEach(() => {
  vi.useFakeTimers();
  start.mockReset().mockResolvedValue(CODE);
  status.mockReset().mockResolvedValue({ status: 'pending' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DeviceFlow', () => {
  it('shows the code and how long it lasts', async () => {
    const { flow, states, last } = setup();
    await flow.start();

    expect(states[0]).toEqual({ phase: 'starting' });
    expect(last()).toEqual({
      phase: 'waiting',
      userCode: 'WDJB-MJHT',
      verificationUri: 'https://github.com/login/device',
      secondsLeft: 900,
    });
    flow.dispose();
  });

  it('counts down every second', async () => {
    const { flow, last } = setup();
    await flow.start();
    await vi.advanceTimersByTimeAsync(3000);

    expect(last()).toMatchObject({ phase: 'waiting', secondsLeft: 897 });
    flow.dispose();
  });

  it('checks at the pace the API asked for, not faster', async () => {
    const { flow } = setup();
    await flow.start();

    await vi.advanceTimersByTimeAsync(4900);
    expect(status).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(status).toHaveBeenCalledTimes(3);
    flow.dispose();
  });

  it('finishes when the user approves, and stops checking', async () => {
    const { flow, last } = setup();
    status.mockResolvedValueOnce({ status: 'pending', error: null }).mockResolvedValueOnce({ status: 'connected', error: null });
    await flow.start();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(last()).toEqual({ phase: 'connected' });
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(status).toHaveBeenCalledTimes(2);
  });

  it.each(['expired', 'denied'] as const)('reports %s from the API', async (outcome) => {
    const { flow, last } = setup();
    status.mockResolvedValue({ status: outcome, error: null });
    await flow.start();
    await vi.advanceTimersByTimeAsync(5000);

    expect(last()).toEqual({ phase: outcome });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes on why the API ended the sign-in when it was not the clock', async () => {
    const { flow, last } = setup();
    status.mockResolvedValue({ status: 'expired', error: 'device_flow_disabled' });
    await flow.start();
    await vi.advanceTimersByTimeAsync(5000);

    expect(last()).toEqual({ phase: 'expired', reason: 'device_flow_disabled' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('expires on its own when the time runs out', async () => {
    const { flow, last } = setup();
    start.mockResolvedValue({ ...CODE, expires_in: 12 });
    await flow.start();
    await vi.advanceTimersByTimeAsync(12_000);

    expect(last()).toEqual({ phase: 'expired' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps waiting through a check that fails', async () => {
    const { flow, last } = setup();
    status.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ status: 'connected' });
    await flow.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(last()).toMatchObject({ phase: 'waiting' });
    await vi.advanceTimersByTimeAsync(5000);

    expect(last()).toEqual({ phase: 'connected' });
  });

  it('reports a code that could not be fetched', async () => {
    const { flow, last } = setup();
    const error = new Error('down');
    start.mockRejectedValue(error);
    await flow.start();

    expect(last()).toEqual({ phase: 'failed', error });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starting again replaces the code and the old timers', async () => {
    const { flow, last } = setup();
    await flow.start();
    await vi.advanceTimersByTimeAsync(3000);
    start.mockResolvedValue({ ...CODE, user_code: 'NEW1-CODE' });
    await flow.start();

    expect(last()).toMatchObject({ phase: 'waiting', userCode: 'NEW1-CODE', secondsLeft: 900 });
    // One countdown and one pending check, not two of each.
    expect(vi.getTimerCount()).toBe(2);
    flow.dispose();
  });

  it('cancel goes back to the start and stops every timer', async () => {
    const { flow, last } = setup();
    await flow.start();
    flow.cancel();

    expect(last()).toEqual({ phase: 'idle' });
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(status).not.toHaveBeenCalled();
  });

  it('dispose stops every timer and reports nothing more', async () => {
    const { flow, states } = setup();
    await flow.start();
    const seen = states.length;
    flow.dispose();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(vi.getTimerCount()).toBe(0);
    expect(states).toHaveLength(seen);
    expect(status).not.toHaveBeenCalled();
  });

  it('ignores an answer that arrives after it was disposed', async () => {
    const { flow, states } = setup();
    let answer!: (value: typeof CODE) => void;
    start.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const started = flow.start();
    flow.dispose();
    answer(CODE);
    await started;

    expect(states).toEqual([{ phase: 'starting' }]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
