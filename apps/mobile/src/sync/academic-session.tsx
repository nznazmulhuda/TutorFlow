import { useEffect } from 'react';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { createAcademicTransport } from './academic-transport';
import { observeConnectivity } from './connectivity';
import { createSyncTransport, retryDelay } from './transport';

const enabled =
  process.env.EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED === '1' &&
  process.env.EXPO_PUBLIC_TUTORFLOW_ACADEMIC_SYNC_ENABLED === '1';
const origin = process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN;

export function AcademicSyncSession() {
  const { tutorId, getIdToken } = useWorkspace();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const parent = createSyncTransport(origin, getIdToken, controller.signal);
    if (!parent) return;
    const storeReady = openStudentStore(tutorId);
    let foreground = false;
    let connected = false;
    let running = false;
    let queued = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unlisten: (() => void) | undefined;
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    function schedule(delay = 500) {
      cancel();
      if (connected && foreground && !controller.signal.aborted)
        timer = setTimeout(() => void run(), delay);
    }
    async function run() {
      if (controller.signal.aborted || !foreground || !connected || !parent) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      try {
        const store = await storeReady;
        await store.synchronizeAcademic(parent, (collection) => {
          const transport = createAcademicTransport(
            origin,
            collection,
            getIdToken,
            controller.signal,
          );
          if (!transport) throw new Error('Academic sync API is not configured.');
          return transport;
        });
        failures = 0;
      } catch (error) {
        const delay = retryDelay(++failures, error);
        if (delay !== null && !queued) schedule(delay);
      } finally {
        running = false;
        if (queued) {
          queued = false;
          schedule();
        }
      }
    }
    void storeReady
      .then((store) => {
        if (!controller.signal.aborted)
          unlisten = store.onAcademicChange(() => {
            failures = 0;
            schedule();
          });
      })
      .catch(() => {});
    const unsubscribe = observeConnectivity((online, visible) => {
      if (connected === online && foreground === visible) return;
      connected = online;
      foreground = visible;
      failures = 0;
      schedule();
    });
    return () => {
      controller.abort();
      cancel();
      unlisten?.();
      unsubscribe();
    };
  }, [tutorId, getIdToken]);
  return null;
}
