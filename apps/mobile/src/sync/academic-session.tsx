import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { createBillingTransport } from './billing-transport';
import { createWorkspaceTransport } from './workspace-transport';
import { createSchedulingTransport } from './scheduling-transport';
import { createAcademicTransport } from './academic-transport';
import { observeConnectivity } from './connectivity';
import { createSyncTransport, retryDelay, SyncRequestError } from './transport';

import {
  academicEnabled,
  billingEnabled,
  schedulingEnabled,
  origin,
} from './workspace-sync-config';

export function AcademicSyncSession() {
  return academicEnabled ? <WorkspaceDomainSync domain="academics" /> : null;
}

export function SchedulingSyncSession() {
  return schedulingEnabled && !billingEnabled ? <WorkspaceDomainSync domain="scheduling" /> : null;
}

export function BillingSyncSession() {
  return billingEnabled ? <WorkspaceDomainSync domain="billing" /> : null;
}

function WorkspaceDomainSync({ domain }: { domain: 'academics' | 'scheduling' | 'billing' }) {
  const { tutorId, getIdToken } = useWorkspace();
  const [pauseReason, setPauseReason] = useState<'conflict' | 'large'>();
  const retry = useRef<(() => void) | null>(null);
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
    retry.current = () => {
      failures = 0;
      schedule(0);
    };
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
            const batches = createWorkspaceTransport(origin, getIdToken, controller.signal);
            if (!billing || !batches) throw new Error('Billing sync API is not configured.');
            await store.synchronizeBilling(parent, scheduling, batches, billing);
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
        if (!controller.signal.aborted) setPauseReason(undefined);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof SyncRequestError && (error.status === 409 || error.status === 413)) {
          // A record saved while this round was running can cause one mismatch, so a conflict
          // gets two more full rounds. Unchanged records are not retried beyond that.
          if (error.status === 409 && ++failures < 3) {
            schedule(2000);
            return;
          }
          queued = false;
          setPauseReason(error.status === 413 ? 'large' : 'conflict');
          return;
        }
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
      retry.current = null;
      controller.abort();
      cancel();
      unlisten?.();
      unsubscribe();
    };
  }, [tutorId, getIdToken, domain]);
  if (!pauseReason) return null;
  return (
    <View
      className="gap-1 border-b border-flow-border bg-flow-bg p-3"
      accessibilityLiveRegion="polite"
    >
      <Text className="text-flow-text">
        {pauseReason === 'large'
          ? 'Too many changes to sync together. Keep this app installed: your changes are still saved on this device.'
          : 'Cloud sync paused. Your changes are still saved on this device.'}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => retry.current?.()}>
        <Text className="font-semibold text-flow-text">Try sync again</Text>
      </Pressable>
    </View>
  );
}
