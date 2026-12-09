import type { Database } from '@nozbe/watermelondb';
import { synchronize } from '@nozbe/watermelondb/sync';
import type { SyncTransport } from './transport';

export function localAcademicSync(database: Database) {
  let active: Promise<void> | undefined;
  return (transport: SyncTransport) => {
    if (active) return active;
    active = synchronize({ database, ...transport }).finally(() => {
      active = undefined;
    });
    return active;
  };
}
