import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthorizeUrl } from '@/lib/api';
import { POPUP_POLL_MS, POPUP_TIMEOUT_MS, PopupFlow, type PopupFlowState, type PopupHandle } from '../popupFlow';

vi.mock('@/lib/api', () => ({ getAuthorizeUrl: vi.fn() }));

const authorize = vi.mocked(getAuthorizeUrl);
const URL = 'https://accounts.google.com/o/oauth2/v2/auth?state=abc';

function setup({ blocked = false } = {}) {
  const popup: PopupHandle & { close: ReturnType<typeof vi.fn<() => void>> } = { location: { href: '' }, close: vi.fn<() => void>() };
  const openWindow = vi.fn(() => (blocked ? null : popup));
  const isConnected = vi.fn(async () => false);
  const states: PopupFlowState[] = [];
  const flow = new PopupFlow('google', { openWindow, isConnected }, (state) => states.push(state));
  const last = () => states[states.length - 1];
  return { flow, popup, openWindow, isConnected, states, last };
}

beforeEach(() => {
  vi.useFakeTimers();
  authorize.mockReset().mockResolvedValue({ provider: 'google', authorize_url: URL, state: 'abc' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PopupFlow', () => {
  it('opens the window before asking the API, then sends it to the sign-in page', async () => {
    const { flow, popup, openWindow, last } = setup();
    const started = flow.start('es');
    // Still inside the click: the window is already open, the API has not answered.
    expect(openWindow).toHaveBeenCalledTimes(1);
    expect(popup.location.href).toBe('');
    await started;

    expect(authorize).toHaveBeenCalledWith('google', 'es');
    expect(popup.location.href).toBe(URL);
    expect(last()).toEqual({ phase: 'waiting', url: URL, blocked: false });
    flow.dispose();
  });

  it('offers the link when the browser blocks the window', async () => {
    const { flow, last } = setup({ blocked: true });
    await flow.start('en');

    expect(last()).toEqual({ phase: 'waiting', url: URL, blocked: true });
    flow.dispose();
  });

  it('re-reads the connections until the service is connected', async () => {
    const { flow, isConnected, last } = setup();
    isConnected.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await flow.start('en');
    await vi.advanceTimersByTimeAsync(POPUP_POLL_MS * 2);
    expect(last()).toMatchObject({ phase: 'waiting' });
    await vi.advanceTimersByTimeAsync(POPUP_POLL_MS);

    expect(last()).toEqual({ phase: 'connected' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps waiting when a re-read fails', async () => {
    const { flow, isConnected, last } = setup();
    isConnected.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(true);
    await flow.start('en');
    await vi.advanceTimersByTimeAsync(POPUP_POLL_MS * 2);

    expect(last()).toEqual({ phase: 'connected' });
  });

  it('gives up after the time limit', async () => {
    const { flow, last } = setup();
    await flow.start('en');
    await vi.advanceTimersByTimeAsync(POPUP_TIMEOUT_MS + POPUP_POLL_MS);

    expect(last()).toEqual({ phase: 'timedOut' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes the empty window and reports the reason when the API refuses', async () => {
    const { flow, popup, last } = setup();
    const error = new Error('{"detail":"Google is not set up"}');
    authorize.mockRejectedValue(error);
    await flow.start('en');

    expect(popup.close).toHaveBeenCalled();
    expect(last()).toEqual({ phase: 'failed', error });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancel goes back to the start and stops re-reading', async () => {
    const { flow, isConnected, last } = setup();
    await flow.start('en');
    flow.cancel();
    await vi.advanceTimersByTimeAsync(POPUP_POLL_MS * 5);

    expect(last()).toEqual({ phase: 'idle' });
    expect(isConnected).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dispose stops re-reading and reports nothing more', async () => {
    const { flow, isConnected, states } = setup();
    await flow.start('en');
    const seen = states.length;
    flow.dispose();
    await vi.advanceTimersByTimeAsync(POPUP_POLL_MS * 5);

    expect(states).toHaveLength(seen);
    expect(isConnected).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
