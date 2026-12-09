import {
  exceedsAtomicPushRows,
  parseBillingPullResult,
  parseBillingSyncPush,
} from '@tutorflow/validation';
import {
  atomicPushBody,
  makeSyncRequest,
  SyncRequestError,
  type SyncTransport,
} from './transport.ts';

export function createBillingTransport(
  origin: string | undefined,
  token: (refresh?: boolean) => Promise<string>,
  signal: AbortSignal,
  request = fetch,
): SyncTransport | null {
  const send = makeSyncRequest(origin, token, signal, request);
  if (!send) return null;
  const base = '/api/v1/sync/billing';
  return {
    async pullChanges({ lastPulledAt, schemaVersion, migration }) {
      if (schemaVersion !== 4 || migration)
        throw new SyncRequestError(422, 'Unsupported billing schema');
      const query = new URLSearchParams({
        schemaVersion: '4',
        lastPulledAt: String(lastPulledAt ?? 0),
      });
      const result = parseBillingPullResult(await send(base + '/pull?' + query, 'GET'));
      if (!result || (lastPulledAt && result.timestamp < lastPulledAt))
        throw new SyncRequestError(422, 'Invalid billing checkpoint');
      return result;
    },
    async pushChanges({ changes, lastPulledAt }) {
      if (exceedsAtomicPushRows(changes))
        throw new SyncRequestError(413, 'Sync batch exceeds the record limit');
      const empty = { created: [], updated: [], deleted: [] };
      const parsed = parseBillingSyncPush({
        lastPulledAt,
        changes: {
          local_billing_plans: empty,
          local_billing_invoices: empty,
          local_billing_pauses: empty,
          ...changes,
        },
      });
      if (!parsed) throw new SyncRequestError(422, 'Invalid local billing batch');
      const grouped = {
        local_billing_plans: {
          ...empty,
          created: parsed.rows
            .filter((row) => row.collection === 'local_billing_plans')
            .map((row) => row.wire),
        },
        local_billing_invoices: {
          ...empty,
          created: parsed.rows
            .filter((row) => row.collection === 'local_billing_invoices')
            .map((row) => row.wire),
        },
        local_billing_pauses: {
          ...empty,
          created: parsed.rows
            .filter((row) => row.collection === 'local_billing_pauses')
            .map((row) => row.wire),
        },
        local_payment_ledger: {
          ...empty,
          created: parsed.rows
            .filter((row) => row.collection === 'local_payment_ledger')
            .map((row) => row.wire),
        },
        local_tutor_expenses: { ...empty, created: parsed.expenses.map((row) => row.wire) },
      };
      await send(base + '/push', 'POST', atomicPushBody({ lastPulledAt, changes: grouped }));
    },
  };
}
