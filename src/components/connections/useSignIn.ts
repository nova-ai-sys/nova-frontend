import { useCallback, useEffect, useRef, useState } from 'react';
import { refreshConnections } from '@/hooks/useConnections';
import type { ConnectionProvider } from '@/lib/types';
import { DEVICE_IDLE, DeviceFlow, type DeviceFlowState } from './deviceFlow';
import { POPUP_IDLE, PopupFlow, type PopupFlowState, type PopupHandle } from './popupFlow';

const POPUP_WIDTH = 520;
const POPUP_HEIGHT = 680;

/** An empty window centred over this one, ready to be sent to the sign-in page. */
function openSignInWindow(): PopupHandle | null {
  const left = window.screenX + (window.outerWidth - POPUP_WIDTH) / 2;
  const top = window.screenY + (window.outerHeight - POPUP_HEIGHT) / 2;
  return window.open(
    '',
    'nova-oauth',
    `width=${POPUP_WIDTH},height=${POPUP_HEIGHT},left=${left},top=${top}`,
  );
}

/**
 * Sign-in in the service's own window. `onConnected` runs once the service
 * shows up as connected; call `reset` when the card has caught up. Every timer
 * stops when the component goes away.
 */
export function usePopupSignIn(provider: ConnectionProvider, onConnected: () => void) {
  const [state, setState] = useState<PopupFlowState>(POPUP_IDLE);
  const flowRef = useRef<PopupFlow | null>(null);
  const onConnectedRef = useRef(onConnected);
  useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  useEffect(() => {
    const flow = new PopupFlow(
      provider,
      {
        openWindow: openSignInWindow,
        isConnected: async () => {
          const { connections } = await refreshConnections();
          return connections.some((c) => c.provider === provider && c.connected);
        },
      },
      (next) => {
        setState(next);
        if (next.phase === 'connected') onConnectedRef.current();
      },
    );
    flowRef.current = flow;
    return () => {
      flow.dispose();
      flowRef.current = null;
    };
  }, [provider]);

  const start = useCallback((lang: string) => void flowRef.current?.start(lang), []);
  const reset = useCallback(() => flowRef.current?.cancel(), []);
  return { state, start, reset };
}

/** Sign-in with a code typed at the service (GitHub). Same contract as `usePopupSignIn`. */
export function useDeviceSignIn(onConnected: () => void) {
  const [state, setState] = useState<DeviceFlowState>(DEVICE_IDLE);
  const flowRef = useRef<DeviceFlow | null>(null);
  const onConnectedRef = useRef(onConnected);
  useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  useEffect(() => {
    const flow = new DeviceFlow((next) => {
      setState(next);
      if (next.phase === 'connected') onConnectedRef.current();
    });
    flowRef.current = flow;
    return () => {
      flow.dispose();
      flowRef.current = null;
    };
  }, []);

  const start = useCallback(() => void flowRef.current?.start(), []);
  const reset = useCallback(() => flowRef.current?.cancel(), []);
  return { state, start, reset };
}
