import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import type { WorkspaceAdapterOptions } from './workspace-adapter.types';

export function workspaceAdapter({
  dbName,
  schema,
  migrations,
  onSetUpError,
}: WorkspaceAdapterOptions) {
  return new SQLiteAdapter({ dbName, schema, migrations, onSetUpError, jsi: false });
}
