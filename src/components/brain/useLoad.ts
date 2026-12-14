import { useCallback, useEffect, useState } from 'react';

interface Loaded<T> {
  key: string | null;
  attempt: number;
  data?: T;
  error?: unknown;
}

/**
 * Load something that is identified by `key`, and load it again when the key
 * changes or `reload` is called. Pass `null` to load nothing.
 *
 * While the same thing is being reloaded the previous data stays, so the
 * screen does not blink; data for another key is never shown. `load` must be
 * stable (`useCallback`) — a new function is a new request.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Loaded<T>>({ key: null, attempt: -1 });

  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then(
      (data) => {
        if (live) setState({ key, attempt, data });
      },
      (error: unknown) => {
        if (live) setState((prev) => ({ key, attempt, error, data: prev.key === key ? prev.data : undefined }));
      },
    );
    return () => {
      live = false;
    };
  }, [key, attempt, load]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current = key !== null && state.key === key;
  const fresh = current && state.attempt === attempt;

  return {
    data: current ? state.data : undefined,
    error: fresh ? state.error : undefined,
    loading: key !== null && !fresh,
    reload,
  };
}
