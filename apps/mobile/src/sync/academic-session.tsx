import { useEffect } from 'react';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { createBillingTransport } from './billing-transport';
import { createSchedulingTransport } from './scheduling-transport';
import { createAcademicTransport } from './academic-transport';
import { observeConnectivity } from './connectivity';
import { createSyncTransport, retryDelay } from './transport';

const baseEnabled = process.env.EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED === '1';
const academicEnabled =
  baseEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_ACADEMIC_SYNC_ENABLED === '1';
const schedulingEnabled =
  baseEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_SCHEDULING_SYNC_ENABLED === '1';
const billingEnabled =
  schedulingEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_BILLING_SYNC_ENABLED === '1';
const origin = process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN;

export function AcademicSyncSession() {
  return academicEnabled ? <WorkspaceDomainSync domain="academics" /> : null;
}

export function SchedulingSyncSession() {
  return schedulingEnabled ? <WorkspaceDomainSync domain="scheduling" /> : null;
}

export function BillingSyncSession() {
  return billingEnabled ? <WorkspaceDomainSync domain="billing" /> : null;
}

function WorkspaceDomainSync({ domain }: { domain: 'academics' | 'scheduling' | 'billing' }) {
  const { tutorId, getIdToken } = useWorkspace();
  useEffect(() => {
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
        if (domain === 'scheduling' || domain === 'billing') {
          const scheduling = createSchedulingTransport(origin, getIdToken, controller.signal);
          if (!scheduling) throw new Error('Scheduling sync API is not configured.');
          if (domain === 'billing') {
            const billing = createBillingTransport(origin, getIdToken, controller.signal);
            if (!billing) throw new Error('Billing sync API is not configured.');
            await store.synchronizeBilling(parent, scheduling, billing);
          } else {
            await store.synchronizeScheduling(parent, scheduling);
          }
        } else {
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
        }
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
        if (controller.signal.aborted) return;
        const changed = () => {
          failures = 0;
          schedule();
        };
        unlisten =
          domain === 'scheduling'
            ? store.onSchedulingChange(changed)
            : domain === 'billing'
              ? store.onBillingChange(changed)
              : store.onAcademicChange(changed);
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
  }, [tutorId, getIdToken, domain]);
  return null;
}
