import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { ProbeEvent, schema } from './schema';

// IndexedDB persists the proof-of-concept entries across reloads.
export const db = new Database({
  adapter: new LokiJSAdapter({
    schema,
    dbName: 'tutorflow-poc-v1',
    useWebWorker: false,
    useIncrementalIndexedDB: true,
  }),
  modelClasses: [ProbeEvent],
});
