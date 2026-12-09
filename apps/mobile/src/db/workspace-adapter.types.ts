import type { appSchema } from '@nozbe/watermelondb';
import type { schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';

export type WorkspaceAdapterOptions = {
  dbName: string;
  schema: ReturnType<typeof appSchema>;
  migrations?: ReturnType<typeof schemaMigrations>;
  onSetUpError: (error: Error) => void;
  onQuotaExceededError: () => void;
  extraIncrementalIDBOptions: { onDidOverwrite: () => void; onversionchange: () => void };
};
