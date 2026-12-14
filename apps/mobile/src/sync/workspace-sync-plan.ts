import { checkAborted } from '../workspace/abort';
import { SyncRequestError } from './transport';

const domains = [
  'students',
  'scheduling',
  'batches',
  'billing',
  'homework',
  'syllabus',
  'exams',
] as const;
export type SyncDomain = (typeof domains)[number];
const prerequisites: Partial<Record<SyncDomain, SyncDomain>> = {
  scheduling: 'students',
  batches: 'scheduling',
  billing: 'scheduling',
  homework: 'students',
  syllabus: 'students',
  exams: 'students',
};
export type DomainSyncResult =
  'synced' | 'blocked' | 'conflict' | 'large' | 'auth' | 'unavailable' | 'error';
export type WorkspaceSyncResult = Partial<Record<SyncDomain, DomainSyncResult>>;

export async function runWorkspaceSync(
  commands: Partial<Record<SyncDomain, () => Promise<void>>>,
  signal: AbortSignal,
): Promise<WorkspaceSyncResult> {
  const result: WorkspaceSyncResult = {};
  for (const domain of domains) {
    checkAborted(signal);
    const sync = commands[domain];
    if (!sync) continue;
    const parent = prerequisites[domain];
    if (parent && result[parent] !== 'synced') {
      result[domain] = 'blocked';
      continue;
    }
    try {
      await sync();
      result[domain] = 'synced';
    } catch (error) {
      checkAborted(signal);
      const code = error instanceof SyncRequestError ? error.status : null;
      result[domain] =
        code === 409
          ? 'conflict'
          : code === 413
            ? 'large'
            : code === 401 || code === 403
              ? 'auth'
              : code === 503
                ? 'unavailable'
                : 'error';
    }
  }
  checkAborted(signal);
  return result;
}
