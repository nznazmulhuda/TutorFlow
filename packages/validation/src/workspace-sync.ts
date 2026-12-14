import { z } from 'zod';
import { exceedsAtomicPushRows } from './atomic-sync-limits.ts';
import { batchInput, teachingTerms } from './batches.ts';
import { enrollmentDate, minorUnits } from './common.ts';
import { syncCursor } from './sync.ts';

export const workspaceSyncCollections = ['batches', 'batch_members', 'teacher_details'] as const;
export type WorkspaceSyncCollection = (typeof workspaceSyncCollections)[number];

// Early memberships used "student:batch" as their id.
const recordId = z.string().regex(/^[A-Za-z0-9_:-]{1,130}$/);
const text = z.string().max(200).optional();

export const batchMemberSnapshot = z.strictObject({
  id: recordId.optional(),
  studentId: recordId,
  batchId: recordId.optional(),
  title: z.string().max(200).optional(),
  joinedOn: enrollmentDate,
  endedOn: enrollmentDate.optional(),
  discountMinor: minorUnits.optional(),
  terms: teachingTerms.optional(),
});
export const teacherDetailsSnapshot = z.strictObject({
  name: text,
  phone: text,
  subjects: text,
  qualification: text,
  institution: text,
  address: text,
});
const snapshots = {
  batches: batchInput,
  batch_members: batchMemberSnapshot,
  teacher_details: teacherDetailsSnapshot,
};

const rawRow = z.preprocess(
  (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const fields = { ...value };
    Reflect.deleteProperty(fields, '_status');
    Reflect.deleteProperty(fields, '_changed');
    return fields;
  },
  z.strictObject({ id: recordId, snapshot: z.string().max(12_000) }),
);
export type WorkspaceWire = z.output<typeof rawRow>;

export function parseWorkspaceRow(
  collection: WorkspaceSyncCollection,
  value: unknown,
): WorkspaceWire | null {
  const raw = rawRow.safeParse(value);
  if (!raw.success) return null;
  try {
    const snapshot = snapshots[collection].safeParse(JSON.parse(raw.data.snapshot));
    return snapshot.success ? { id: raw.data.id, snapshot: JSON.stringify(snapshot.data) } : null;
  } catch {
    return null;
  }
}

const tableChanges = z.strictObject({
  created: z.array(rawRow),
  updated: z.array(rawRow),
  deleted: z.array(recordId),
});
const none = { created: [], updated: [], deleted: [] };
const changeSet = z.strictObject({
  batches: tableChanges.default(none),
  batch_members: tableChanges.default(none),
  teacher_details: tableChanges.default(none),
});
export type WorkspaceChanges = z.output<typeof changeSet>;

function normalize(changes: WorkspaceChanges): WorkspaceChanges | null {
  const result: WorkspaceChanges = {
    batches: { created: [], updated: [], deleted: [] },
    batch_members: { created: [], updated: [], deleted: [] },
    teacher_details: { created: [], updated: [], deleted: [] },
  };
  for (const collection of workspaceSyncCollections) {
    const seen = new Set<string>();
    for (const kind of ['created', 'updated'] as const)
      for (const raw of changes[collection][kind]) {
        const row = parseWorkspaceRow(collection, raw);
        if (!row || seen.has(row.id)) return null;
        seen.add(row.id);
        result[collection][kind].push(row);
      }
    for (const id of changes[collection].deleted) {
      if (seen.has(id)) return null;
      seen.add(id);
      result[collection].deleted.push(id);
    }
  }
  return result;
}

const push = z.strictObject({ lastPulledAt: syncCursor.min(1), changes: changeSet });
export function parseWorkspacePush(value: unknown) {
  const input = push.safeParse(value);
  if (!input.success || exceedsAtomicPushRows(input.data.changes)) return null;
  const changes = normalize(input.data.changes);
  return changes ? { lastPulledAt: input.data.lastPulledAt, changes } : null;
}

const pull = z.strictObject({ timestamp: syncCursor.min(1), changes: changeSet });
export function parseWorkspacePullResult(value: unknown) {
  const output = pull.safeParse(value);
  if (!output.success) return null;
  const changes = normalize(output.data.changes);
  return changes ? { timestamp: output.data.timestamp, changes } : null;
}

export const workspacePullQuery = z.strictObject({
  schemaVersion: z.literal('2'),
  lastPulledAt: z
    .string()
    .max(16)
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(syncCursor)
    .optional(),
});
