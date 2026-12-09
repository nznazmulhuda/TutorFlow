import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { ProbeEvent, schema } from './schema';

// Prove the bridge path in an EAS development build before enabling JSI.
export const db = new Database({
  adapter: new SQLiteAdapter({ schema, dbName: 'tutorflow-poc-v1', jsi: false }),
  modelClasses: [ProbeEvent],
});
