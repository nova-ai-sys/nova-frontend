import { getGitHubDeviceStatus, startGitHubDeviceFlow } from '@/lib/api';
import type { DeviceFlowStart, DeviceFlowStatusResponse } from '@/lib/types';

/** Where a sign-in by code (GitHub) stands. */
export type DeviceFlowState =
  | { phase: 'idle' }
  | { phase: 'starting' }
  | { phase: 'waiting'; userCode: string; verificationUri: string; secondsLeft: number }
  | { phase: 'connected' }
  /** `reason` is set when the sign-in ended for a cause of its own, not the clock. */
  | { phase: 'expired'; reason?: string }
  | { phase: 'denied'; reason?: string }
  | { phase: 'failed'; error: unknown };

export const DEVICE_IDLE: DeviceFlowState = { phase: 'idle' };

/**
 * Runs one sign-in by code: asks the API for a code, counts down its lifetime
 * and checks at the pace the API asked for until the user approves, refuses or
 * runs out of time. Framework-free so the timers can be tested; the component
 * owns one instance and calls `dispose` when it goes away.
 */
export class DeviceFlow {
  private onChange: (state: DeviceFlowState) => void;
  /** Bumped on every start/cancel, so a late answer from an old run is ignored. */
  private run = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;

  constructor(onChange: (state: DeviceFlowState) => void) {
    this.onChange = onChange;
  }

  /** Get a code and start waiting. Starting again replaces the code in use. */
  async start(): Promise<void> {
    this.clearTimers();
    const run = ++this.run;
    this.onChange({ phase: 'starting' });

    let started: DeviceFlowStart;
    try {
      started = await startGitHubDeviceFlow();
    } catch (error) {
      if (run === this.run) this.onChange({ phase: 'failed', error });
      return;
    }
    if (run !== this.run) return;

    const deadline = Date.now() + started.expires_in * 1000;
    const interval = Math.max(1, started.interval) * 1000;
    const secondsLeft = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    const waiting = (): DeviceFlowState => ({
      phase: 'waiting',
      userCode: started.user_code,
      verificationUri: started.verification_uri,
      secondsLeft: secondsLeft(),
    });

    this.onChange(waiting());

    this.tickTimer = setInterval(() => {
      if (secondsLeft() <= 0) this.finish(run, { phase: 'expired' });
      else this.onChange(waiting());
    }, 1000);

    const poll = async () => {
      this.pollTimer = null;
      let answer: DeviceFlowStatusResponse = { status: 'pending' };
      try {
        answer = await getGitHubDeviceStatus();
      } catch {
        // One missed check is not the end of the sign-in: keep waiting until
        // the code itself runs out.
      }
      if (run !== this.run) return;
      const { status, error } = answer;
      if (status === 'pending') this.pollTimer = setTimeout(poll, interval);
      else if (status === 'connected') this.finish(run, { phase: 'connected' });
      else this.finish(run, error ? { phase: status, reason: error } : { phase: status });
    };
    this.pollTimer = setTimeout(poll, interval);
  }

  /** Stop waiting and go back to the start. */
  cancel(): void {
    this.clearTimers();
    this.run++;
    this.onChange(DEVICE_IDLE);
  }

  /** Stop everything for good; nothing is reported after this. */
  dispose(): void {
    this.clearTimers();
    this.run++;
    this.onChange = () => {};
  }

  private finish(run: number, state: DeviceFlowState): void {
    if (run !== this.run) return;
    this.clearTimers();
    this.run++;
    this.onChange(state);
  }

  private clearTimers(): void {
    if (this.pollTimer !== null) clearTimeout(this.pollTimer);
    if (this.tickTimer !== null) clearInterval(this.tickTimer);
    this.pollTimer = null;
    this.tickTimer = null;
  }
}
