import {
  exceedsAtomicPushRows,
  parseWorkspacePullResult,
  parseWorkspacePush,
} from '@tutorflow/validation';
import {
  atomicPushBody,
  makeSyncRequest,
  SyncRequestError,
  type SyncTransport,
} from './transport.ts';

/** Batches, batch members and the teacher's details. */
export function createWorkspaceTransport(
  origin: string | undefined,
  token: (refresh?: boolean) => Promise<string>,
  signal: AbortSignal,
  request = fetch,
): SyncTransport | null {
  const send = makeSyncRequest(origin, token, signal, request);
  if (!send) return null;
  const base = '/api/v1/sync/workspace';
  return {
    async pullChanges({ lastPulledAt, schemaVersion, migration }) {
      if (schemaVersion !== 2 || migration)
        throw new SyncRequestError(422, 'Unsupported batch schema');
      const query = new URLSearchParams({
        schemaVersion: '2',
        lastPulledAt: String(lastPulledAt ?? 0),
      });
      const result = parseWorkspacePullResult(await send(base + '/pull?' + query, 'GET'));
      if (!result || (lastPulledAt && result.timestamp < lastPulledAt))
        throw new SyncRequestError(422, 'Invalid batch checkpoint');
      return result;
    },
    async pushChanges({ changes, lastPulledAt }) {
      if (exceedsAtomicPushRows(changes))
        throw new SyncRequestError(413, 'Sync batch exceeds the record limit');
      const parsed = parseWorkspacePush({ lastPulledAt, changes });
      if (!parsed) throw new SyncRequestError(422, 'Invalid local batch records');
      await send(base + '/push', 'POST', atomicPushBody(parsed));
    },
  };
}
