import { observeConnectivity } from './connectivity';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { openStudentStore } from '../students/store';
import { createSyncTransport, retryDelay } from './transport';

type Store = Awaited<ReturnType<typeof openStudentStore>>;
type State = 'disabled' | 'waiting' | 'syncing' | 'synced' | 'offline' | 'error';
const enabled = process.env.EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED === '1';
const origin = process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN;

export function useStudentSync(
  store: Store | undefined,
  getToken: (refresh?: boolean) => Promise<string>,
  onSynced: () => Promise<void>,
) {
  const [status, setStatus] = useState<State>(enabled ? 'waiting' : 'disabled');
  const action = useRef<(delay: number) => void>(() => {});
  const trigger = useCallback((delay = 0) => action.current(delay), []);

  useEffect(() => {
    if (!enabled || !store) return;
    const controller = new AbortController();
    const transport = createSyncTransport(origin, getToken, controller.signal);
    if (!transport) {
      setStatus('error');
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let busy = false;
    let queued = false;
    let connected = false;
    let foreground = false;

    function cancelTimer() {
      if (timer) clearTimeout(timer);
      timer = undefined;
    }

    async function run() {
      if (controller.signal.aborted || !store || !transport || !foreground) return;
      if (!connected) {
        setStatus('offline');
        return;
      }
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      setStatus('syncing');
      try {
        await store.synchronize(transport);
        if (controller.signal.aborted) return;
        await onSynced();
        failures = 0;
        if (!controller.signal.aborted) setStatus(connected ? 'synced' : 'offline');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!connected) {
          setStatus('offline');
          return;
        }
        setStatus('error');
        failures++;
        const retry = retryDelay(failures, error);
        if (retry !== null && !queued) timer = setTimeout(() => void run(), retry);
      } finally {
        busy = false;
        if (queued && !controller.signal.aborted) {
          queued = false;
          cancelTimer();
          timer = setTimeout(() => void run(), 500);
        }
      }
    }

    function schedule(delay = 0) {
      cancelTimer();
      timer = setTimeout(() => void run(), delay);
    }
    action.current = (delay) => {
      failures = 0;
      schedule(delay);
    };
    const unlisten = observeConnectivity((network, visible) => {
      const changed = connected !== network || foreground !== visible;
      connected = network;
      foreground = visible;
      if (!network || !visible) {
        cancelTimer();
        if (!network) setStatus('offline');
      } else if (changed) {
        failures = 0;
        schedule();
      }
    });
    return () => {
      controller.abort();
      cancelTimer();
      action.current = () => {};
      unlisten();
    };
  }, [store, getToken, onSynced]);

  return { status, trigger };
}
