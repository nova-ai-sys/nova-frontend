import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EVENTS_URL } from '@/lib/api';
import { notificationSupport, readNotifyPref, readSoundPref, shouldNotify } from '@/lib/alertPrefs';
import { installAudioUnlock, playChime } from '@/lib/chime';
import { useI18n } from '@/lib/i18n';
import type { LiveEvent } from '@/lib/types';
import { notificationBody, parseLiveEvent, retryDelay } from '@/components/inbox/inbox';
import { refreshInboxCount } from './useInboxCount';

/** Fired on `window` when a routine result reaches the inbox; the inbox page reloads on it. */
export const INBOX_EVENT = 'nova:inbox';

/** Fired on `window` with a Drive import's progress; the project's documents follow it. */
export const IMPORT_EVENT = 'nova:import';

type InboxEvent = Extract<LiveEvent, { type: 'inbox' }>;

/**
 * The app's one connection to `GET /api/v1/events`, opened by the shell.
 *
 * When a routine's result arrives it refreshes the unread count, tells an
 * open inbox page, plays the chime (if it is on), shows a system notification
 * when the tab is in the background (if allowed) and returns a sentence for a
 * polite live region. The stream reconnects with a growing wait when it drops,
 * and catches the count up when it is back.
 */
export function useLiveEvents(): string {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [announcement, setAnnouncement] = useState('');

  // Read through a ref so the connection is opened once, not per language change.
  const onInbox = useRef<(event: InboxEvent) => void>(() => {});
  useEffect(() => {
    onInbox.current = (event) => {
      void refreshInboxCount();
      window.dispatchEvent(new CustomEvent<InboxEvent>(INBOX_EVENT, { detail: event }));
      if (readSoundPref()) playChime();

      const name = event.task_name.trim() || t('inbox.unnamed');
      // Cleared first, so the same sentence twice is still announced twice.
      setAnnouncement('');
      window.setTimeout(() => setAnnouncement(t('inbox.live', { name })), 50);

      if (shouldNotify({ pref: readNotifyPref(), support: notificationSupport(), hidden: document.hidden })) {
        try {
          const notification = new Notification('NOVA', {
            body: notificationBody(event, { unnamed: t('inbox.unnamed'), failed: t('inbox.notifyFailed') }),
            tag: 'nova-inbox',
          });
          notification.onclick = () => {
            window.focus();
            navigate('/inbox');
            notification.close();
          };
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    };
  }, [t, navigate]);

  useEffect(() => {
    installAudioUnlock();
    if (typeof EventSource === 'undefined') return;

    let source: EventSource | null = null;
    let timer: number | undefined;
    let attempt = 0;
    let stopped = false;

    const connect = () => {
      source = new EventSource(EVENTS_URL);
      source.onopen = () => {
        // Back after a drop: results may have arrived meanwhile.
        if (attempt > 0) void refreshInboxCount();
        attempt = 0;
      };
      source.onmessage = (message: MessageEvent<string>) => {
        const event = parseLiveEvent(message.data);
        if (event?.type === 'inbox') onInbox.current(event);
        else if (event?.type === 'import') window.dispatchEvent(new CustomEvent(IMPORT_EVENT, { detail: event.job }));
      };
      // The browser's own retry gives up on an error status (the API not up
      // yet behind the dev proxy), so reconnecting is done here, with backoff.
      source.onerror = () => {
        source?.close();
        source = null;
        if (stopped) return;
        timer = window.setTimeout(connect, retryDelay(attempt));
        attempt += 1;
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      source?.close();
    };
  }, []);

  return announcement;
}
