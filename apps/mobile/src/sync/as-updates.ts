import type { SyncDatabaseChangeSet, SyncTableChangeSet } from '@nozbe/watermelondb/sync/index.js';

/**
 * A pull returns the records this device pushed in its previous round. Watermelon reports those as
 * errors when they are marked as created, so every record is applied as an update
 * (use with `sendCreatedAsUpdated`). Records that do not exist yet are still created.
 */
export function asUpdates(changes: SyncDatabaseChangeSet): SyncDatabaseChangeSet {
  return Object.fromEntries(
    Object.entries(changes as Record<string, SyncTableChangeSet>).map(([table, change]) => [
      table,
      { ...change, created: [], updated: [...change.created, ...change.updated] },
    ]),
  ) as SyncDatabaseChangeSet;
}
