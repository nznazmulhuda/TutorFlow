import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import { StudentConflictSettings } from './student-conflict-settings';
import { createAcademicTransport } from './academic-transport';
import { createBillingTransport } from './billing-transport';
import { createWorkspaceTransport } from './workspace-transport';
import { observeConnectivity } from './connectivity';
import { createSchedulingTransport } from './scheduling-transport';
import { createSyncTransport } from './transport';
import {
  academicEnabled,
  baseEnabled,
  billingEnabled,
  origin,
  schedulingEnabled,
} from './workspace-sync-config';
import { runWorkspaceSync, type SyncDomain, type WorkspaceSyncResult } from './workspace-sync-plan';

const labels: Record<SyncDomain, string> = {
  students: 'Students and guardians',
  scheduling: 'Schedule and attendance',
  batches: 'Batches and teacher profile',
  billing: 'Billing and expenses',
  homework: 'Homework',
  syllabus: 'Syllabus',
  exams: 'Exams',
};
const summaries = {
  synced: 'Sync finished',
  blocked: 'Waiting for related records to sync first',
  conflict: 'Paused because a cloud record differs',
  large: 'Paused because this batch is too large',
  auth: 'Account verification is required',
  unavailable: 'Cloud sync is currently unavailable',
  error: 'Could not sync',
};

export function WorkspaceSyncSettings() {
  const { tutorId, getIdToken } = useWorkspace();
  const { palette } = useAppearance();
  const active = useRef<AbortController | null>(null);
  const [online, setOnline] = useState<boolean | undefined>();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<WorkspaceSyncResult>({});
  useEffect(() => {
    setRunning(false);
    setMessage('');
    setResult({});
    const unsubscribe = observeConnectivity((online) => setOnline(online));
    return () => {
      active.current?.abort();
      active.current = null;
      unsubscribe();
    };
  }, [tutorId, getIdToken]);

  async function syncNow() {
    if (!baseEnabled || active.current || online !== true) return;
    const controller = new AbortController();
    active.current = controller;
    setRunning(true);
    setMessage('');
    setResult({});
    try {
      const parent = createSyncTransport(origin, getIdToken, controller.signal);
      if (!parent) {
        setMessage(
          'The cloud connection is not configured. Your records are still on this device.',
        );
        return;
      }
      const store = await openStudentStore(tutorId);
      const scheduling = schedulingEnabled
        ? createSchedulingTransport(origin, getIdToken, controller.signal)
        : null;
      const billing = billingEnabled
        ? createBillingTransport(origin, getIdToken, controller.signal)
        : null;
      const commands: Parameters<typeof runWorkspaceSync>[0] = {
        students: () => store.synchronize(parent),
      };
      if (scheduling) commands.scheduling = () => store.synchronizeScheduleRecords(scheduling);
      const batches = billingEnabled
        ? createWorkspaceTransport(origin, getIdToken, controller.signal)
        : null;
      if (batches) commands.batches = () => store.synchronizeBatchRecords(batches);
      if (billing) commands.billing = () => store.synchronizeBillingRecords(billing);
      if (academicEnabled) {
        for (const [domain, table] of [
          ['homework', 'local_homework'],
          ['syllabus', 'local_syllabus'],
          ['exams', 'local_exams'],
        ] as const) {
          const transport = createAcademicTransport(origin, table, getIdToken, controller.signal);
          if (transport)
            commands[domain] = () => store.synchronizeAcademicRecords(table, transport);
        }
      }
      const latest = await runWorkspaceSync(commands, controller.signal);
      if (!controller.signal.aborted) setResult(latest);
    } catch {
      if (!controller.signal.aborted)
        setMessage('Could not finish sync. Your changes remain on this device.');
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRunning(false);
      }
    }
  }

  const entries = Object.entries(result) as [SyncDomain, (typeof result)[SyncDomain]][];
  const enabledAll = academicEnabled && schedulingEnabled && billingEnabled;
  return (
    <View
      className="gap-2 rounded-xl border p-4"
      style={{ borderColor: palette.border, backgroundColor: palette.surface }}
    >
      <Text
        accessibilityRole="header"
        className="text-base font-semibold"
        style={{ color: palette.text }}
      >
        Cloud sync
      </Text>
      <Text style={{ color: palette.secondary }} accessibilityLiveRegion="polite">
        {!baseEnabled
          ? 'Cloud sync is off. Your records are saved on this device.'
          : running
            ? 'Syncing enabled records…'
            : online === false
              ? 'Offline. Local changes stay on this device.'
              : message ||
                (enabledAll
                  ? 'Sync all enabled workspace records.'
                  : 'Some record types are local-only in this build.')}
      </Text>
      {baseEnabled && (
        <Pressable
          accessibilityRole="button"
          disabled={running || online !== true}
          accessibilityState={{ disabled: running || online !== true }}
          onPress={() => void syncNow()}
          className="min-h-12 justify-center self-start"
        >
          <Text style={{ color: palette.accent }} className="font-semibold">
            Sync now
          </Text>
        </Pressable>
      )}
      {entries.map(
        ([domain, outcome]) =>
          outcome && (
            <Text key={domain} style={{ color: palette.secondary }}>
              {labels[domain]}: {summaries[outcome]}
            </Text>
          ),
      )}
      {baseEnabled && <StudentConflictSettings onResolved={() => void syncNow()} />}
      {entries.some(([, outcome]) => outcome !== 'synced') && (
        <Text style={{ color: palette.secondary }}>
          Changes that did not sync are still saved here.
        </Text>
      )}
    </View>
  );
}
