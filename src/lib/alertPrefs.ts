/**
 * How NOVA lets the user know a routine's result reached the inbox: a chime,
 * and a system notification when the tab is in the background. Both choices
 * live in this browser only (Settings → General).
 */

export const SOUND_KEY = 'nova-alert-sound';
export const NOTIFY_KEY = 'nova-alert-notify';

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'setItem'>;

function read(storage: ReadStorage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** The chime is on unless it was turned off. */
export function readSoundPref(storage: ReadStorage | undefined = globalThis.localStorage): boolean {
  return read(storage, SOUND_KEY) !== '0';
}

/** Notifications are off until they are turned on (and the browser allowed them). */
export function readNotifyPref(storage: ReadStorage | undefined = globalThis.localStorage): boolean {
  return read(storage, NOTIFY_KEY) === '1';
}

const listeners = new Set<() => void>();

export function subscribePrefs(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function write(storage: WriteStorage | undefined, key: string, on: boolean): void {
  try {
    storage?.setItem(key, on ? '1' : '0');
  } catch {
    /* private mode — the choice lasts for this page only */
  }
  listeners.forEach((fn) => fn());
}

export const writeSoundPref = (on: boolean, storage: WriteStorage | undefined = globalThis.localStorage) =>
  write(storage, SOUND_KEY, on);
export const writeNotifyPref = (on: boolean, storage: WriteStorage | undefined = globalThis.localStorage) =>
  write(storage, NOTIFY_KEY, on);

export type NotifySupport = 'unsupported' | NotificationPermission;

/** What the browser says about system notifications. */
export function notificationSupport(scope: { Notification?: { permission: NotificationPermission } } = globalThis): NotifySupport {
  const N = scope.Notification;
  return N && typeof N.permission === 'string' ? N.permission : 'unsupported';
}

/** Whether a notification should be shown now. */
export function shouldNotify(opts: { pref: boolean; support: NotifySupport; hidden: boolean }): boolean {
  return opts.pref && opts.support === 'granted' && opts.hidden;
}

export type EnableOutcome = { on: true } | { on: false; problem: 'denied' | 'dismissed' | 'unsupported' };

/**
 * Turn system notifications on: ask the browser when it has not been asked,
 * and only switch the preference on once it says yes.
 */
export async function enableNotifications(
  scope: { Notification?: { permission: NotificationPermission; requestPermission?: () => Promise<NotificationPermission> } } = globalThis,
  storage: WriteStorage | undefined = globalThis.localStorage,
): Promise<EnableOutcome> {
  const N = scope.Notification;
  if (!N || typeof N.permission !== 'string') return { on: false, problem: 'unsupported' };
  let permission = N.permission;
  if (permission === 'default' && typeof N.requestPermission === 'function') {
    try {
      permission = await N.requestPermission();
    } catch {
      permission = 'default';
    }
  }
  if (permission !== 'granted') return { on: false, problem: permission === 'denied' ? 'denied' : 'dismissed' };
  writeNotifyPref(true, storage);
  return { on: true };
}
