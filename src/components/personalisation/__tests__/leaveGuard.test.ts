import { describe, expect, it, vi } from 'vitest';
import { guardNavigator } from '../leaveGuard';

describe('guardNavigator', () => {
  const makeNavigator = () => {
    const calls: unknown[][] = [];
    const navigator = {
      push(...args: unknown[]) {
        calls.push(['push', this === navigator, ...args]);
      },
      replace(...args: unknown[]) {
        calls.push(['replace', this === navigator, ...args]);
      },
    };
    return { navigator, calls };
  };

  it('holds a navigation back until it is allowed', () => {
    const { navigator, calls } = makeNavigator();
    let proceed: (() => void) | null = null;
    guardNavigator(navigator, (go) => (proceed = go));

    navigator.push('/brain', { from: 'link' });
    expect(calls).toEqual([]);
    expect(proceed).toBeTypeOf('function');

    proceed!();
    expect(calls).toEqual([['push', true, '/brain', { from: 'link' }]]);
  });

  it('guards replace as well, even when called without its object', () => {
    const { navigator, calls } = makeNavigator();
    const onAttempt = vi.fn((go: () => void) => go());
    guardNavigator(navigator, onAttempt);
    const { replace } = navigator;
    replace('/review');
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([['replace', true, '/review']]);
  });

  it('puts the navigator back when released', () => {
    const { navigator, calls } = makeNavigator();
    const { push, replace } = navigator;
    const onAttempt = vi.fn();
    const release = guardNavigator(navigator, onAttempt);
    release();
    expect(navigator.push).toBe(push);
    expect(navigator.replace).toBe(replace);
    navigator.push('/chat');
    expect(onAttempt).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });
});
