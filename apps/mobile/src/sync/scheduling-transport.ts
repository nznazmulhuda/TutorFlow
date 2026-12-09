import {
  exceedsAtomicPushRows,
  parseSchedulingPullResult,
  parseWeeklySchedulePush,
} from '@tutorflow/validation';
import {
  atomicPushBody,
  makeSyncRequest,
  SyncRequestError,
  type SyncTransport,
} from './transport.ts';

export function createSchedulingTransport(
  origin: string | undefined,
  token: (refresh?: boolean) => Promise<string>,
  signal: AbortSignal,
  request = fetch,
): SyncTransport | null {
  const send = makeSyncRequest(origin, token, signal, request);
  if (!send) return null;
  return {
    async pullChanges({ lastPulledAt, schemaVersion, migration }) {
      if (schemaVersion !== 3 || migration)
        throw new SyncRequestError(422, 'Unsupported scheduling schema');
      const query = new URLSearchParams({
        schemaVersion: '3',
        lastPulledAt: String(lastPulledAt ?? 0),
      });
      const result = parseSchedulingPullResult(
        await send('/api/v1/sync/scheduling/pull?' + query, 'GET'),
      );
      if (!result || (lastPulledAt && result.timestamp < lastPulledAt))
        throw new SyncRequestError(422, 'Invalid scheduling checkpoint');
      return result;
    },
    async pushChanges({ changes, lastPulledAt }) {
      if (exceedsAtomicPushRows(changes))
        throw new SyncRequestError(413, 'Sync batch exceeds the record limit');
      const empty = { created: [], updated: [], deleted: [] };
      const normalized = parseWeeklySchedulePush({
        lastPulledAt,
        changes: { weekly_schedules: empty, ...changes },
      });
      if (!normalized) throw new SyncRequestError(422, 'Invalid local scheduling batch');
      await send(
        '/api/v1/sync/scheduling/push',
        'POST',
        atomicPushBody({
          lastPulledAt,
          changes: {
            weekly_schedules: normalized.changes,
            class_replacements: normalized.replacements,
            class_attendance: normalized.attendance,
          },
        }),
      );
    },
  };
}
