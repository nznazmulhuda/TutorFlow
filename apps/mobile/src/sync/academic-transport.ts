import {
  parseAcademicPullResult,
  splitAcademicBacklog,
  type AcademicCollection,
} from '@tutorflow/validation';
import { makeSyncRequest, SyncRequestError, type SyncTransport } from './transport.ts';

export function createAcademicTransport(
  origin: string | undefined,
  collection: AcademicCollection,
  token: (refresh?: boolean) => Promise<string>,
  signal: AbortSignal,
  request = fetch,
): SyncTransport | null {
  const send = makeSyncRequest(origin, token, signal, request);
  if (!send) return null;
  const base = '/api/v1/sync/academic/' + collection;
  return {
    async pullChanges({ lastPulledAt, schemaVersion, migration }) {
      if (migration || schemaVersion !== 1)
        throw new SyncRequestError(422, 'Unsupported academic schema');
      const query = new URLSearchParams({
        schemaVersion: '1',
        lastPulledAt: String(lastPulledAt ?? 0),
      });
      const output = parseAcademicPullResult(
        collection,
        await send(base + '/pull?' + query.toString(), 'GET'),
      );
      if (!output || (lastPulledAt && output.timestamp < lastPulledAt))
        throw new SyncRequestError(422, 'Invalid academic checkpoint');
      return { timestamp: output.timestamp, changes: { [collection]: output.changes } };
    },
    async pushChanges({ changes, lastPulledAt }) {
      if (Object.keys(changes).some((key) => key !== collection))
        throw new SyncRequestError(422, 'Invalid academic collection');
      const batches = splitAcademicBacklog(collection, {
        lastPulledAt,
        changes: Object.entries(changes).find(([key]) => key === collection)?.[1],
      });
      if (!batches) throw new SyncRequestError(422, 'Invalid local academic batch');
      // Watermelon only marks the queue as sent after every independent chunk succeeds.
      for (const batch of batches) await send(base + '/push', 'POST', JSON.stringify(batch));
    },
  };
}
