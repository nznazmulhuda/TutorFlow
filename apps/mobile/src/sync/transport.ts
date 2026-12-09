import { checkAborted } from '../workspace/abort.ts';
import type { SyncPullArgs, SyncPullResult, SyncPushArgs } from '@nozbe/watermelondb/sync';
import {
  atomicPushBytes,
  utf8ByteLength,
  syncPullOutput,
  syncPushInput,
} from '@tutorflow/validation';
import { parseApiOrigin } from '../auth/profile-client.ts';

type GetToken = (refresh?: boolean) => Promise<string>;

export class SyncRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function atomicPushBody(payload: unknown) {
  const body = JSON.stringify(payload);
  if (utf8ByteLength(body) > atomicPushBytes)
    throw new SyncRequestError(413, 'Sync batch exceeds the byte limit');
  return body;
}

export type SyncTransport = {
  pullChanges: (args: SyncPullArgs) => Promise<SyncPullResult>;
  pushChanges: (args: SyncPushArgs) => Promise<void>;
};

export function makeSyncRequest(
  input: string | undefined,
  token: GetToken,
  signal: AbortSignal,
  request = fetch,
) {
  const origin = parseApiOrigin(input);
  if (!origin) return null;

  async function send(path: string, method: 'GET' | 'POST', body?: string) {
    // Android's AbortSignal polyfill may not include static any()/timeout().
    checkAborted(signal);
    const requestController = new AbortController();
    const cancel = () => requestController.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 15_000);
    const deadline = requestController.signal;
    const attempt = async (refresh: boolean) => {
      checkAborted(deadline);
      const value = await token(refresh);
      checkAborted(deadline);
      return request(origin + path, {
        method,
        signal: deadline,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer ' + value,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body,
      });
    };
    try {
      const first = await attempt(false);
      const response = first.status === 401 ? await attempt(true) : first;
      if (!response.ok) throw new SyncRequestError(response.status, 'Sync request failed');
      return method === 'GET' ? await response.json() : null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }

  return send;
}

export function createSyncTransport(
  input: string | undefined,
  token: GetToken,
  signal: AbortSignal,
  request = fetch,
): SyncTransport | null {
  const send = makeSyncRequest(input, token, signal, request);
  if (!send) return null;
  return {
    async pullChanges({ lastPulledAt, schemaVersion, migration }) {
      const query = new URLSearchParams({
        lastPulledAt: String(lastPulledAt ?? 0),
        schemaVersion: String(schemaVersion),
      });
      if (migration) query.set('migration', JSON.stringify(migration));
      const response = await send('/api/v1/sync/pull?' + query.toString(), 'GET');
      const parsed = syncPullOutput.safeParse(response);
      if (!parsed.success || (lastPulledAt && parsed.data.timestamp < lastPulledAt)) {
        throw new SyncRequestError(422, 'Invalid sync response');
      }
      return parsed.data;
    },
    async pushChanges({ changes, lastPulledAt }) {
      const empty = { created: [], updated: [], deleted: [] };
      const parsed = syncPushInput.safeParse({
        changes: { students: empty, guardians: empty, student_guardians: empty, ...changes },
        lastPulledAt,
      });
      if (!parsed.success) throw new SyncRequestError(422, 'Invalid local sync batch');
      await send('/api/v1/sync/push', 'POST', JSON.stringify(parsed.data));
    },
  };
}

export function retryDelay(failure: number, error: unknown, random = Math.random) {
  if (
    failure >= 4 ||
    (error instanceof SyncRequestError &&
      error.status !== 409 &&
      error.status !== 429 &&
      error.status < 500)
  )
    return null;
  const base = Math.min(30_000, 1500 * 2 ** Math.max(0, failure - 1));
  return Math.round(base * (0.75 + random() * 0.5));
}
