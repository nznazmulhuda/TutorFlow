import { billingPullQuery, parseBillingSyncPush } from '@tutorflow/validation';
import type { createBillingSyncRepository } from '../sync/billing-repository.ts';
import { registerAuditedSync } from './audited-sync.ts';

export type BillingRepository = ReturnType<typeof createBillingSyncRepository>;
export function registerBillingSync(
  server: Parameters<typeof registerAuditedSync>[0],
  auth: Parameters<typeof registerAuditedSync>[1],
  repo?: BillingRepository,
  origin?: string,
) {
  registerAuditedSync(
    server,
    auth,
    '/api/v1/sync/billing',
    (query) => {
      const parsed = billingPullQuery.safeParse(query);
      return parsed.success ? (parsed.data.lastPulledAt ?? 0) : null;
    },
    parseBillingSyncPush,
    repo,
    origin,
  );
}
