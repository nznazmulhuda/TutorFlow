import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import type { WorkspaceAdapterOptions } from './workspace-adapter.types';

export function workspaceAdapter(options: WorkspaceAdapterOptions) {
  return new LokiJSAdapter({
    ...options,
    useWebWorker: false,
    useIncrementalIndexedDB: true,
    extraLokiOptions: { autosaveInterval: 300 },
  });
}
