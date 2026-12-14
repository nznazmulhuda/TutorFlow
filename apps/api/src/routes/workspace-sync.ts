import { parseWorkspacePush, workspacePullQuery } from '@tutorflow/validation';
import type { createWorkspaceSyncRepository } from '../sync/workspace-repository.ts';
import { registerAuditedSync } from './audited-sync.ts';

export type WorkspaceRepository = ReturnType<typeof createWorkspaceSyncRepository>;
export function registerWorkspaceSync(
  server: Parameters<typeof registerAuditedSync>[0],
  auth: Parameters<typeof registerAuditedSync>[1],
  repo?: WorkspaceRepository,
  origin?: string,
) {
  registerAuditedSync(
    server,
    auth,
    '/api/v1/sync/workspace',
    (query) => {
      const parsed = workspacePullQuery.safeParse(query);
      return parsed.success ? (parsed.data.lastPulledAt ?? 0) : null;
    },
    parseWorkspacePush,
    repo,
    origin,
  );
}
