import { describe, expect, it } from 'vitest';
import {
  NOTIFY_KEY,
  SOUND_KEY,
  enableNotifications,
  notificationSupport,
  readNotifyPref,
  readSoundPref,
  shouldNotify,
  writeSoundPref,
} from '../alertPrefs';

function memory(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe('result alert preferences', () => {
  it('sound is on and notifications off until chosen otherwise', () => {
    const storage = memory();
    expect(readSoundPref(storage)).toBe(true);
    expect(readNotifyPref(storage)).toBe(false);
    writeSoundPref(false, storage);
    expect(storage.data[SOUND_KEY]).toBe('0');
    expect(readSoundPref(storage)).toBe(false);
    expect(readNotifyPref(memory({ [NOTIFY_KEY]: '1' }))).toBe(true);
  });

  it('survives a storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('private mode');
      },
    };
    expect(readSoundPref(broken)).toBe(true);
    expect(readNotifyPref(broken)).toBe(false);
  });

  it('notifies only when wanted, allowed and the tab is hidden', () => {
    expect(shouldNotify({ pref: true, support: 'granted', hidden: true })).toBe(true);
    expect(shouldNotify({ pref: true, support: 'granted', hidden: false })).toBe(false);
    expect(shouldNotify({ pref: false, support: 'granted', hidden: true })).toBe(false);
    expect(shouldNotify({ pref: true, support: 'denied', hidden: true })).toBe(false);
    expect(notificationSupport({})).toBe('unsupported');
  });
});

describe('enableNotifications', () => {
  const scope = (permission: NotificationPermission, answer: NotificationPermission = permission) => ({
    Notification: { permission, requestPermission: async () => answer },
  });

  it('asks the browser, and turns on only when it says yes', async () => {
    const storage = memory();
    expect(await enableNotifications(scope('default', 'granted'), storage)).toEqual({ on: true });
    expect(storage.data[NOTIFY_KEY]).toBe('1');
  });

  it('stays off and says why when refused, dismissed or unsupported', async () => {
    const storage = memory();
    expect(await enableNotifications(scope('denied'), storage)).toEqual({ on: false, problem: 'denied' });
    expect(await enableNotifications(scope('default', 'default'), storage)).toEqual({ on: false, problem: 'dismissed' });
    expect(await enableNotifications({}, storage)).toEqual({ on: false, problem: 'unsupported' });
    expect(storage.data[NOTIFY_KEY]).toBeUndefined();
  });
});
