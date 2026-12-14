import { createServer } from './app.ts';
import { firebaseTokenVerifier, openCloudDatabase, openCloudSync } from './cloud.ts';

import { createAcademicSyncRepository } from './sync/academic-repository.ts';
import { createWeeklyScheduleSyncRepository } from './sync/weekly-schedule-repository.ts';
import { createBillingSyncRepository } from './sync/billing-repository.ts';
import { createWorkspaceSyncRepository } from './sync/workspace-repository.ts';
import { createSyncRepository } from './sync/repository.ts';
import { tutorProfileRepository } from './db/profile.ts';

export { createServer };

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const databaseUrl = process.env.DATABASE_URL?.trim();
const db = projectId && databaseUrl ? openCloudDatabase(databaseUrl) : undefined;
const sync =
  projectId && databaseUrl && process.env.TUTORFLOW_ENABLE_SYNC === '1'
    ? openCloudSync(databaseUrl)
    : undefined;
// Batches decide how classes and fees are made, so they travel with billing.
const billingEnabled =
  process.env.TUTORFLOW_ENABLE_SCHEDULING_SYNC === '1' &&
  process.env.TUTORFLOW_ENABLE_BILLING_SYNC === '1';
const server = createServer({
  sync: sync ? createSyncRepository(sync) : undefined,
  academicSync:
    sync && process.env.TUTORFLOW_ENABLE_ACADEMIC_SYNC === '1'
      ? createAcademicSyncRepository(sync)
      : undefined,
  schedulingSync:
    sync && process.env.TUTORFLOW_ENABLE_SCHEDULING_SYNC === '1'
      ? createWeeklyScheduleSyncRepository(sync)
      : undefined,
  billingSync: sync && billingEnabled ? createBillingSyncRepository(sync) : undefined,
  workspaceSync: sync && billingEnabled ? createWorkspaceSyncRepository(sync) : undefined,
  browserOrigin: process.env.BROWSER_ORIGIN,
  profiles: db ? tutorProfileRepository((query) => db.execute(query)) : undefined,
  verifyIdToken: projectId
    ? firebaseTokenVerifier(projectId, process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON)
    : undefined,
});

if (sync) server.addHook('onClose', () => sync.close());

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4100);
  await server.listen({ host: '127.0.0.1', port });
}

export default server;
