import type { Database } from '@nozbe/watermelondb';
import { synchronize, type SyncDatabaseChangeSet } from '@nozbe/watermelondb/sync/index.js';
import { asUpdates } from './as-updates.ts';
import { protectLocalRows } from './local-conflicts.ts';
import type { SyncTransport } from './transport.ts';

export function auditedStoreSync(database: Database) {
  let pending: Promise<void> | undefined;
  let tail = Promise.resolve();
  async function acquire() {
    const turn = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await turn;
    return release;
  }
  return {
    async write<T>(task: () => Promise<T>) {
      const release = await acquire();
      try {
        return await database.write(task);
      } finally {
        release();
      }
    },
    synchronize(transport: SyncTransport) {
      if (pending) return pending;
      let release: (() => void) | undefined;
      let remote: SyncDatabaseChangeSet | undefined;
      pending = synchronize({
        database,
        ...transport,
        sendCreatedAsUpdated: true,
        async pullChanges(args) {
          const response = await transport.pullChanges(args);
          if (!('changes' in response))
            throw new Error('Audited sync requires a validated change set.');
          remote = response.changes;
          return { ...response, changes: asUpdates(response.changes) };
        },
        async onWillApplyRemoteChanges() {
          // Lock only around local preflight + apply, not while waiting for networking.
          release = await acquire();
          if (remote) await protectLocalRows(database, remote);
        },
        async onDidPullChanges() {
          release?.();
          release = undefined;
        },
      }).finally(() => {
        release?.();
        pending = undefined;
      });
      return pending;
    },
  };
}
