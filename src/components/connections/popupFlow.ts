import { getAuthorizeUrl } from '@/lib/api';

/** Where a sign-in in the service's own window (Google, Microsoft) stands. */
export type PopupFlowState =
  | { phase: 'idle' }
  | { phase: 'starting' }
  /** `blocked`: the browser refused to open the window, so the page shows the link. */
  | { phase: 'waiting'; url: string; blocked: boolean }
  | { phase: 'connected' }
  | { phase: 'timedOut' }
  | { phase: 'failed'; error: unknown };

export const POPUP_IDLE: PopupFlowState = { phase: 'idle' };

/** The little of a browser window this needs. */
export interface PopupHandle {
  location: { href: string };
  close(): void;
}

export interface PopupFlowDeps {
  /** Open an empty window, or return null when the browser blocks it. */
  openWindow: () => PopupHandle | null;
  /** Re-read the connections and say whether this service is now connected. */
  isConnected: () => Promise<boolean>;
}

/** How often the connections are re-read while the sign-in window is open. */
export const POPUP_POLL_MS = 2000;
/** Stop waiting after this long; the sign-in link does not live for ever. */
export const POPUP_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Runs one sign-in in the service's own window: opens it, then re-reads the
 * connections until the service shows up as connected.
 *
 * It deliberately does not watch whether the window was closed. Sign-in pages
 * may cut the link back to the page that opened them, which makes an open
 * window look closed; the user has a Cancel button instead.
 */
export class PopupFlow {
  private provider: string;
  private deps: PopupFlowDeps;
  private onChange: (state: PopupFlowState) => void;
  /** Bumped on every start/cancel, so a late answer from an old run is ignored. */
  private run = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(provider: string, deps: PopupFlowDeps, onChange: (state: PopupFlowState) => void) {
    this.provider = provider;
    this.deps = deps;
    this.onChange = onChange;
  }

  /**
   * Must be called straight from the click: browsers only let a window open
   * while handling one, so the empty window is opened before the API answers
   * and pointed at the sign-in page afterwards.
   */
  async start(lang: string): Promise<void> {
    this.clearTimer();
    const run = ++this.run;
    const popup = this.deps.openWindow();
    this.onChange({ phase: 'starting' });

    let url: string;
    try {
      url = (await getAuthorizeUrl(this.provider, lang)).authorize_url;
    } catch (error) {
      popup?.close();
      if (run === this.run) this.onChange({ phase: 'failed', error });
      return;
    }
    if (run !== this.run) {
      popup?.close();
      return;
    }

    let blocked = popup === null;
    if (popup) {
      try {
        popup.location.href = url;
      } catch {
        blocked = true;
      }
    }
    this.onChange({ phase: 'waiting', url, blocked });

    const deadline = Date.now() + POPUP_TIMEOUT_MS;
    const poll = async () => {
      this.pollTimer = null;
      let connected = false;
      try {
        connected = await this.deps.isConnected();
      } catch {
        // NOVA not answering for a moment does not end the sign-in.
      }
      if (run !== this.run) return;
      if (connected) this.finish(run, { phase: 'connected' });
      else if (Date.now() >= deadline) this.finish(run, { phase: 'timedOut' });
      else this.pollTimer = setTimeout(poll, POPUP_POLL_MS);
    };
    this.pollTimer = setTimeout(poll, POPUP_POLL_MS);
  }

  /** Stop waiting and go back to the start. */
  cancel(): void {
    this.clearTimer();
    this.run++;
    this.onChange(POPUP_IDLE);
  }

  /** Stop everything for good; nothing is reported after this. */
  dispose(): void {
    this.clearTimer();
    this.run++;
    this.onChange = () => {};
  }

  private finish(run: number, state: PopupFlowState): void {
    if (run !== this.run) return;
    this.clearTimer();
    this.run++;
    this.onChange(state);
  }

  private clearTimer(): void {
    if (this.pollTimer !== null) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }
}
