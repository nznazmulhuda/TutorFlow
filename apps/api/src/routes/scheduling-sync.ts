import { parseWeeklySchedulePush, schedulingPullQuery } from '@tutorflow/validation';
import type { createWeeklyScheduleSyncRepository } from '../sync/weekly-schedule-repository.ts';
import { registerAuditedSync } from './audited-sync.ts';

export type SchedulingRepository = ReturnType<typeof createWeeklyScheduleSyncRepository>;
export function registerSchedulingSync(
  server: Parameters<typeof registerAuditedSync>[0],
  auth: Parameters<typeof registerAuditedSync>[1],
  repo?: SchedulingRepository,
  origin?: string,
) {
  registerAuditedSync(
    server,
    auth,
    '/api/v1/sync/scheduling',
    (query) => {
      const parsed = schedulingPullQuery.safeParse(query);
      return parsed.success ? (parsed.data.lastPulledAt ?? 0) : null;
    },
    parseWeeklySchedulePush,
    repo,
    origin,
  );
}
