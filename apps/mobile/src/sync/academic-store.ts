import type { Database } from '@nozbe/watermelondb';
import { synchronize } from '@nozbe/watermelondb/sync/index.js';
import { asUpdates } from './as-updates.ts';
import type { SyncTransport } from './transport.ts';

export function localAcademicSync(database: Database) {
  let active: Promise<void> | undefined;
  return (transport: SyncTransport) => {
    if (active) return active;
    active = synchronize({
      database,
      ...transport,
      sendCreatedAsUpdated: true,
      async pullChanges(args) {
        const response = await transport.pullChanges(args);
        return 'changes' in response
          ? { ...response, changes: asUpdates(response.changes) }
          : response;
      },
    }).finally(() => {
      active = undefined;
    });
    return active;
  };
}
